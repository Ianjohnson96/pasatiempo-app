"use client";

import { useEffect, useId, useRef, useState } from "react";
import { register } from "@/lib/events/actions";
import SubmitButton, { useSubmit } from "@/components/events/public/SubmitButton";
import ErrorSummary from "@/components/events/public/ErrorSummary";
import Confirmation from "@/components/events/public/Confirmation";
import { questionError, type FieldError } from "@/lib/events/validate";
import { shownAnswer } from "@/lib/events/format";
import {
  isAnswered,
  isValidGhin,
  normalizeGhin,
  playerLabel,
  startRoles,
  teamMakeup,
  teamSize,
  validateTeam,
  type TeamInput,
  type TeamSize,
} from "@/lib/events/tournament";
import QuestionInput from "@/components/events/QuestionInput";
import type { SeatInfo } from "@/components/events/RegistrationForm";
import type {
  Answer,
  CustomField,
  EventRec,
  Player,
  PlayerRole,
} from "@/lib/events/types";

type Mode = "public" | "preview" | "admin";
type Step = "form" | "review" | "done";
type Errs = Record<string, string>;

// What each seat's card says under its name.
function seatSub(size: TeamSize, i: number): string {
  if (i === 0) return "The club member entering the team";
  return size === 2 ? "Your partner for the event" : "A member or a guest";
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GENERIC_ERROR = "Something went wrong. Please try again.";

function blankPlayer(role: PlayerRole): Player {
  return { role, name: "", email: "", ghin: "", answers: {} };
}

function startTeam(size: TeamSize, initial?: TeamInput): TeamInput {
  return {
    players: startRoles(size).map((role, i) => {
      const p = initial?.players[i];
      // a foursome keeps each saved player's member/guest choice
      const r = size === 4 && i > 0 && p ? p.role : role;
      return p ? { ...p, role: r, answers: { ...p.answers } } : blankPlayer(role);
    }),
    teamAnswers: { ...(initial?.teamAnswers ?? {}) },
  };
}

// Every problem at once, keyed by field, so both cards can show their errors
// together. The wording matches validateTeam's (without the role prefix).
function fieldErrors(
  fields: CustomField[],
  team: TeamInput,
  enforceRequired: boolean,
  picked: boolean[],
): Errs {
  const errs: Errs = {};
  team.players.forEach((p, i) => {
    const role = `p${i}`;
    if (!picked[i]) errs[`${role}.role`] = "Check Member or Guest";
    if (!p.name.trim()) errs[`${role}.name`] = "Enter a name";
    if (!EMAIL_RE.test(p.email.trim()))
      errs[`${role}.email`] = "Enter an email address like name@example.com";
    if (!normalizeGhin(p.ghin))
      errs[`${role}.ghin`] = "Enter a GHIN number";
    else if (!isValidGhin(p.ghin))
      errs[`${role}.ghin`] = "Enter a GHIN number using digits only";
    if (enforceRequired) {
      for (const f of fields) {
        if (f.scope === "player" && f.required && !isAnswered(p.answers[f.id]))
          errs[`${role}.q.${f.id}`] = questionError(f);
      }
    }
  });
  if (enforceRequired) {
    for (const f of fields) {
      if (f.scope === "team" && f.required && !isAnswered(team.teamAnswers[f.id]))
        errs[`team.q.${f.id}`] = questionError(f);
    }
  }
  return errs;
}

// "Player 3: please enter a name." → { seat: 2, text: "Please enter a name." }
function splitSeatError(
  msg: string,
  size: TeamSize,
): { seat: number | null; text: string } {
  for (let i = 0; i < size; i++) {
    const prefix = `${playerLabel(size, i)}: `;
    if (msg.startsWith(prefix)) {
      const rest = msg.slice(prefix.length);
      return { seat: i, text: rest.charAt(0).toUpperCase() + rest.slice(1) };
    }
  }
  return { seat: null, text: msg };
}

export default function TeamEntryForm({
  event,
  seats,
  mode,
  initial,
  lockMemberEmail = false,
  onSubmit,
}: {
  event: EventRec;
  seats: SeatInfo;
  mode: Mode;
  initial?: { team: TeamInput; phone: string };
  lockMemberEmail?: boolean;
  onSubmit?: (
    team: TeamInput,
    phone: string,
    sendEmails: boolean,
  ) => Promise<string | null>;
}) {
  const isAdmin = mode === "admin";
  const isPreview = mode === "preview";
  const isEdit = initial !== undefined;
  const playerFields = event.customFields.filter((f) => f.scope === "player");
  const teamFields = event.customFields.filter((f) => f.scope === "team");

  const size = teamSize(event);
  const roleGroup = useId();
  const [team, setTeam] = useState<TeamInput>(() => startTeam(size, initial?.team));
  // In a foursome, players 2–4 start unchecked: each must be checked off as a
  // member or a guest (a saved team has already been).
  const [picked, setPicked] = useState<boolean[]>(() =>
    startRoles(size).map((_, i) => size === 2 || i === 0 || !!initial?.team.players[i]),
  );
  function pickRole(i: number, role: PlayerRole) {
    setPlayer(i, { role });
    setPicked((p) => p.map((x, j) => (j === i ? true : x)));
  }
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [sendEmails, setSendEmails] = useState(true);
  const [step, setStep] = useState<Step>("form");
  const [attempt, setAttempt] = useState(0);
  const [serverTries, setServerTries] = useState(0);
  const [cardErr, setCardErr] = useState<Record<number, string | undefined>>({});
  const [formErr, setFormErr] = useState("");
  const { phase, busy: submitting, run } = useSubmit();
  const [doneStatus, setDoneStatus] = useState<"confirmed" | "waitlist">(
    "confirmed",
  );

  const rootRef = useRef<HTMLDivElement>(null);
  const firstStep = useRef(true);

  // Errors appear after the first "Review" press and then track each edit.
  const errs: Errs =
    attempt > 0 ? fieldErrors(event.customFields, team, !isAdmin, picked) : {};

  const willWaitlist = seats.full && event.waitlistEnabled;
  // A new public entry can't go in; staff (admin) may still add or edit.
  const closedFull =
    seats.full && !event.waitlistEnabled && !isEdit && !isAdmin;

  // Bring the top of the form into view when the step changes (the review and
  // confirmation screens are shorter than the form on a phone).
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [step]);

  // After a failed attempt the error summary at the top takes focus (see
  // ErrorSummary); its links lead to each field.

  function setPlayer(i: number, patch: Partial<Player>) {
    setTeam((t) => ({
      ...t,
      players: t.players.map((p, j) => (j === i ? { ...p, ...patch } : p)),
    }));
    if (cardErr[i]) setCardErr((c) => ({ ...c, [i]: undefined }));
  }
  function setPlayerAnswer(i: number, id: string, v: Answer) {
    setTeam((t) => ({
      ...t,
      players: t.players.map((p, j) =>
        j === i ? { ...p, answers: { ...p.answers, [id]: v } } : p,
      ),
    }));
  }
  function setTeamAnswer(id: string, v: Answer) {
    setTeam((t) => ({ ...t, teamAnswers: { ...t.teamAnswers, [id]: v } }));
  }

  // Route an error to the card it belongs to, or to the form as a whole.
  function showError(msg: string) {
    setServerTries((n) => n + 1);
    const { seat, text } = splitSeatError(msg, size);
    if (seat !== null) {
      setCardErr({ [seat]: text });
      setFormErr("");
    } else {
      setCardErr({});
      setFormErr(msg);
    }
  }

  // Client-side check: true when the team is ready to submit.
  function check(): boolean {
    setAttempt((n) => n + 1);
    setCardErr({});
    setFormErr("");
    const local = fieldErrors(event.customFields, team, !isAdmin, picked);
    if (Object.keys(local).length > 0) return false;
    const invalid = validateTeam(event, team, { enforceRequired: !isAdmin });
    if (invalid) {
      showError(invalid);
      return false;
    }
    return true;
  }

  async function send() {
    setFormErr("");
    let status: "confirmed" | "waitlist" = willWaitlist
      ? "waitlist"
      : "confirmed";
    const err = await run(
      async (): Promise<string | null> => {
        try {
          if (onSubmit) return await onSubmit(team, phone, sendEmails);
          const member = team.players[0];
          const res = await register({
            slug: event.slug,
            name: member.name,
            email: member.email,
            phone,
            partySize: 1,
            guestNames: [],
            slotIds: [],
            answers: {},
            team,
          });
          if (res.ok && (res.status === "confirmed" || res.status === "waitlist"))
            status = res.status;
          else if (res.ok) status = "confirmed";
          else return res.error ?? GENERIC_ERROR;
          return null;
        } catch {
          return GENERIC_ERROR;
        }
      },
      (e) => e === null,
    );
    if (err) {
      // Player-specific problems go back to the form, on the right card.
      if (splitSeatError(err, size).seat !== null && step === "review") setStep("form");
      showError(err);
      return;
    }
    if (isAdmin) return; // the admin screen closes or refreshes itself
    setDoneStatus(status);
    setStep("done");
  }

  async function onFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isPreview || closedFull) return;
    if (!check()) return;
    if (isAdmin) await send();
    else setStep("review");
  }

  const member = team.players[0];
  const everyone = size === 2 ? "both players" : "all four players";
  const makeup = teamMakeup(team.players.map((p, i) => (picked[i] ? p.role : null)));
  const members = makeup.members;

  // ---- Confirmation -------------------------------------------------------
  if (step === "done") {
    return (
      <div className="team-entry" ref={rootRef}>
        <div className="card">
          <div className="success-box">
            <div className="check-circle" aria-hidden="true">
              <svg
                className="check-mark"
                viewBox="0 0 48 48"
                width="44"
                height="44"
                aria-hidden="true"
              >
                <path d="M12 25.5l8 8L36 16" />
              </svg>
            </div>
            {isEdit ? (
              <>
                <h2>Your team is updated</h2>
                <p className="muted">
                  Thanks, {member.name.trim().split(/\s+/)[0]}. Your changes
                  to your <strong>{event.title}</strong> entry are saved.
                </p>
              </>
            ) : doneStatus === "waitlist" ? (
              <>
                <h2>You&apos;re on the waitlist</h2>
                <p className="muted">
                  Your team is on the waitlist. A confirmation email has been
                  sent to {everyone}.
                </p>
              </>
            ) : (
              <>
                <h2>Your team is entered</h2>
                <p className="muted">
                  A confirmation email has been sent to {everyone}.
                </p>
              </>
            )}
          </div>
          {!isAdmin && (
            <Confirmation
              event={event}
              status={isEdit ? "confirmed" : doneStatus}
              email={member.email}
              slotIds={[]}
            />
          )}
          <TeamSummary
            size={size}
            team={team}
            phone={phone}
            playerFields={playerFields}
            teamFields={teamFields}
            title={event.title}
          />
        </div>
      </div>
    );
  }

  // ---- Review -------------------------------------------------------------
  if (step === "review") {
    return (
      <div className="team-entry" ref={rootRef}>
        <div className="card review-team">
          <div className="review-head">
            <h3>Review your team</h3>
            <p className="muted">
              Check {size === 2 ? "both players’" : "every player’s"} details, then{" "}
              {isEdit ? "save your changes" : "submit your entry"}.
            </p>
          </div>
          {willWaitlist && !isEdit && (
            <div className="notice warn">
              The field is full, so this team will join the{" "}
              <strong>waitlist</strong>.
            </div>
          )}
          <TeamSummary
            size={size}
            team={team}
            phone={phone}
            playerFields={playerFields}
            teamFields={teamFields}
            title={event.title}
          />
          {formErr && (
            <div className="notice err" role="alert">
              {formErr}
            </div>
          )}
          <div className="review-actions">
            <button
              type="button"
              className="btn secondary"
              onClick={() => setStep("form")}
              disabled={submitting}
            >
              Edit
            </button>
            <SubmitButton type="button" phase={phase} onClick={send}>
              {isEdit ? "Save changes" : "Submit entry"}
            </SubmitButton>
          </div>
        </div>
      </div>
    );
  }

  // ---- Form ---------------------------------------------------------------
  // Everything to fix, for the summary at the top of the form.
  const summary: FieldError[] = [
    ...Object.entries(errs).map(([key, msg]) => {
      const [scope, kind, qid] = key.split(".");
      const q = kind === "q" ? event.customFields.find((f) => f.id === qid) : undefined;
      const text = q ? questionError(q) : msg;
      if (scope === "team") return { field: "", message: `Team — ${text}` };
      return {
        field: `pc-${scope}`,
        message: `${playerLabel(size, Number(scope.slice(1)))} — ${text}`,
      };
    }),
    ...Object.entries(cardErr)
      .filter(([, t]) => !!t)
      .map(([seat, t]) => ({
        field: `pc-p${seat}`,
        message: `${playerLabel(size, Number(seat))} — ${t}`,
      })),
    ...(formErr ? [{ field: "", message: formErr }] : []),
  ];
  return (
    <div
      className={`team-entry${isPreview ? " preview" : ""}`}
      ref={rootRef}
    >
      <form onSubmit={onFormSubmit} noValidate>
        <fieldset className="team-fieldset" disabled={isPreview}>
          <ErrorSummary errors={summary} focusKey={attempt + serverTries} />
          {!isAdmin && willWaitlist && !isEdit && (
            <div className="notice warn">
              The field is full — you can still enter your team on the{" "}
              <strong>waitlist</strong>.
            </div>
          )}
          {!isAdmin && closedFull && (
            <div className="notice err">
              The field is full and entries are closed.
            </div>
          )}

          {size === 4 && (
            <div className={`team-shape${makeup.ok ? " ok" : ""}`}>
              <p>
                Teams of four: <strong>two members and two guests</strong>, or{" "}
                <strong>one member and three guests</strong>. Check off each
                player as a member or a guest.
              </p>
              <p className="team-tally" aria-live="polite">
                <span className="tt-label">Your team</span>
                {makeup.text}
                {makeup.ok && <span className="tt-ok"> · ready</span>}
              </p>
            </div>
          )}

          <div className={`team-grid${size === 4 ? " four" : ""}`}>
            {team.players.map((p, i) => {
              const seat = `p${i}`;
              const k = (f: string) => errs[`${seat}.${f}`];
              const lockEmail = i === 0 && lockMemberEmail;
              const hasErr =
                !!cardErr[i] ||
                Object.keys(errs).some((x) => x.startsWith(`${seat}.`));
              return (
                <section
                  key={seat}
                  className={`player-card${hasErr ? " has-err" : ""}`}
                  aria-labelledby={`pc-${seat}`}
                >
                  <header className="player-card-head">
                    <span className="player-card-kicker" id={`pc-${seat}`}>
                      {playerLabel(size, i)}
                    </span>
                    <span className="player-card-sub">{p.name.trim() || seatSub(size, i)}</span>
                  </header>
                  {size === 4 && i > 0 && (
                    <fieldset className={`role-check${k("role") ? " has-err" : ""}`}>
                      <legend>
                        Member or guest? <span className="req">*</span>
                      </legend>
                      <div className="role-opts">
                        {(["member", "guest"] as const).map((r) => {
                          const on = picked[i] && p.role === r;
                          // a third member isn't allowed, so it can't be checked
                          const blocked = r === "member" && !on && members >= 2;
                          return (
                            <label
                              key={r}
                              className={`role-opt${on ? " on" : ""}${blocked ? " off" : ""}`}
                            >
                              <input
                                type="radio"
                                name={`${roleGroup}-${i}`}
                                checked={on}
                                disabled={blocked}
                                onChange={() => pickRole(i, r)}
                              />
                              <span className="role-box" aria-hidden="true" />
                              {r === "member" ? "Member" : "Guest"}
                            </label>
                          );
                        })}
                      </div>
                      {members >= 2 && !picked[i] && (
                        <p className="hint">The team has its two members, so check Guest.</p>
                      )}
                      {k("role") && <p className="field-err">{k("role")}</p>}
                    </fieldset>
                  )}
                  {cardErr[i] && (
                    <div className="notice err" role="alert">
                      {cardErr[i]}
                    </div>
                  )}
                  <TextField
                    label="Name"
                    required
                    value={p.name}
                    error={k("name")}
                    autoComplete={i === 0 ? "name" : "off"}
                    onChange={(v) => setPlayer(i, { name: v })}
                  />
                  <TextField
                    label="Email"
                    type="email"
                    required
                    value={p.email}
                    error={k("email")}
                    readOnly={lockEmail}
                    hint={
                      lockEmail
                        ? "Your entry is under this email."
                        : undefined
                    }
                    autoComplete={i === 0 ? "email" : "off"}
                    onChange={(v) => setPlayer(i, { email: v })}
                  />
                  <TextField
                    label="GHIN #"
                    required
                    value={p.ghin}
                    error={k("ghin")}
                    hint="Usually 7–8 digits"
                    inputMode="numeric"
                    autoComplete="off"
                    onChange={(v) => setPlayer(i, { ghin: v })}
                  />
                  {i === 0 && (
                    <TextField
                      label="Phone"
                      type="tel"
                      value={phone}
                      autoComplete="tel"
                      onChange={setPhone}
                    />
                  )}
                  {playerFields.length > 0 && <div className="player-card-rule" />}
                  {playerFields.map((f) => (
                    <QuestionInput
                      key={f.id}
                      field={f}
                      value={p.answers[f.id]}
                      error={errs[`${seat}.q.${f.id}`]}
                      onChange={(v) => setPlayerAnswer(i, f.id, v)}
                    />
                  ))}
                </section>
              );
            })}
          </div>

          {teamFields.length > 0 && (
            <section className="player-card team-qs" aria-labelledby="pc-team">
              <header className="player-card-head">
                <span className="player-card-kicker" id="pc-team">
                  Team
                </span>
                <span className="player-card-sub">Answered once for the team</span>
              </header>
              {teamFields.map((f) => (
                <QuestionInput
                  key={f.id}
                  field={f}
                  value={team.teamAnswers[f.id]}
                  error={errs[`team.q.${f.id}`]}
                  onChange={(v) => setTeamAnswer(f.id, v)}
                />
              ))}
            </section>
          )}


          {isAdmin && !isEdit && (
            <label className="check team-send">
              <input
                type="checkbox"
                checked={sendEmails}
                onChange={(e) => setSendEmails(e.target.checked)}
              />
              <span>Send confirmation emails</span>
            </label>
          )}

          <button
            className="btn block team-submit"
            type="submit"
            disabled={isPreview || submitting || closedFull}
          >
            {isAdmin
              ? submitting
                ? "Saving…"
                : isEdit
                  ? "Save team"
                  : "Add team"
              : "Review your team →"}
          </button>
          {isPreview && (
            <p className="muted team-preview-note">
              Preview — members submit from the public event page.
            </p>
          )}
        </fieldset>
      </form>
    </div>
  );
}

function TextField({
  label,
  value,
  onChange,
  required,
  error,
  hint,
  type = "text",
  inputMode,
  autoComplete,
  readOnly,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  error?: string;
  hint?: string;
  type?: "text" | "email" | "tel";
  inputMode?: "numeric";
  autoComplete?: string;
  readOnly?: boolean;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const describedBy =
    [hint ? hintId : "", error ? errId : ""].filter(Boolean).join(" ") ||
    undefined;
  return (
    <div className={`field${error ? " has-err" : ""}`}>
      <label htmlFor={id}>
        {label} {required && <span className="req">*</span>}
      </label>
      {hint && (
        <p className="hint" id={hintId}>
          {hint}
        </p>
      )}
      <input
        id={id}
        type={type}
        value={value}
        inputMode={inputMode}
        autoComplete={autoComplete}
        readOnly={readOnly}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.value)}
      />
      {error && (
        <p className="field-err" id={errId}>
          {error}
        </p>
      )}
    </div>
  );
}

// Every player's details and answers, read-only (review and confirmation).
function TeamSummary({
  size,
  team,
  phone,
  playerFields,
  teamFields,
  title,
}: {
  size: TeamSize;
  team: TeamInput;
  phone: string;
  playerFields: CustomField[];
  teamFields: CustomField[];
  title: string;
}) {
  return (
    <div className="review-body" aria-label={`Your team for ${title}`}>
      <div className="team-grid">
        {team.players.map((p, i) => {
          return (
            <div className="review-player" key={i}>
              <div className="player-card-kicker">
                {playerLabel(size, i)}
                {size === 4 && i > 0 && ` · ${p.role === "member" ? "Member" : "Guest"}`}
              </div>
              <div className="review-name">{p.name.trim()}</div>
              <dl className="review-list">
                <ReviewRow label="Email" value={p.email.trim()} />
                <ReviewRow label="GHIN #" value={normalizeGhin(p.ghin)} />
                {i === 0 && phone.trim() && (
                  <ReviewRow label="Phone" value={phone.trim()} />
                )}
                {playerFields.map((f) => (
                  <ReviewRow
                    key={f.id}
                    label={f.label}
                    value={shownAnswer(f, p.answers[f.id]).trim()}
                  />
                ))}
              </dl>
            </div>
          );
        })}
      </div>
      {teamFields.length > 0 && (
        <div className="review-player review-teamqs">
          <div className="player-card-kicker">Team</div>
          <dl className="review-list">
            {teamFields.map((f) => (
              <ReviewRow
                key={f.id}
                label={f.label}
                value={shownAnswer(f, team.teamAnswers[f.id]).trim()}
              />
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

// A long label (usually an admin's question) sits over its answer instead of
// squeezing into the label column.
const LONG_LABEL = 24;

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className={`review-row${label.length > LONG_LABEL ? " long" : ""}`}>
      <dt>{label}</dt>
      <dd>{value || <span className="muted">—</span>}</dd>
    </div>
  );
}

