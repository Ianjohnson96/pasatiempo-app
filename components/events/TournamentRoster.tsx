import Link from "next/link";
import PrintButton from "@/components/events/PrintButton";
import { formatWhen } from "@/lib/events/format";
import { teamNumbers } from "@/lib/events/csv";
import type { EventRec, Player, Registration } from "@/lib/events/types";

// Printable tournament field: one row per team, waitlist below.
export default function TournamentRoster({
  event,
  regs,
}: {
  event: EventRec;
  regs: Registration[];
}) {
  // Same Team # as the CSV and the Manage page (waitlist included).
  const nums = teamNumbers(regs);
  const confirmed = regs.filter((r) => r.status === "confirmed");
  const waitlist = regs.filter((r) => r.status === "waitlist");

  return (
    <main className="roster-print">
      <div
        className="no-print"
        style={{ padding: "18px 20px 0", maxWidth: 920, margin: "0 auto" }}
      >
        <Link
          href={`/admin/events/${event.id}`}
          className="navlink"
          style={{ color: "var(--green)" }}
        >
          ← Back to event
        </Link>
        <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 12 }}>
          <PrintButton />
        </div>
        <hr style={{ margin: "16px 0", border: 0, borderTop: "1px solid var(--line)" }} />
      </div>

      <section className="day-sheet">
        <header className="rs-head">
          <div>
            <h1>{event.title}</h1>
            <div className="rs-when">
              {formatWhen(event.startsAt, event.endsAt) || "Tournament field"}
            </div>
          </div>
          <div className="rs-count">
            <div className="n">{confirmed.length}</div>
            <div className="l">
              {event.capacity ? `of ${event.capacity} teams` : "teams"}
            </div>
          </div>
        </header>

        <h2 className="rs-h2">
          Field &middot; {confirmed.length}{" "}
          {confirmed.length === 1 ? "team" : "teams"}
        </h2>
        {confirmed.length === 0 ? (
          <p className="rs-empty">No teams are entered yet.</p>
        ) : (
          <TeamTable regs={confirmed} nums={nums} />
        )}

        {waitlist.length > 0 && (
          <>
            <h2 className="rs-h2 rs-away">Waitlist &middot; {waitlist.length}</h2>
            <TeamTable regs={waitlist} nums={nums} muted />
          </>
        )}

        <footer className="rs-foot">
          Pasatiempo Golf Club &middot; {event.location || "Pasatiempo"}
        </footer>
      </section>
    </main>
  );
}

function TeamTable({
  regs,
  nums,
  muted = false,
}: {
  regs: Registration[];
  nums: Map<string, number>;
  muted?: boolean;
}) {
  return (
    <table className={`rs-table rs-teams${muted ? " rs-muted" : ""}`}>
      <thead>
        <tr>
          <th className="rs-num">Team #</th>
          <th>Member</th>
          <th>Guest</th>
          <th>Contact</th>
        </tr>
      </thead>
      <tbody>
        {regs.map((r) => {
          const member = playerFor(r, "member");
          // a foursome lists its extra players under the seat they took
          const members = (r.players ?? []).filter((p) => p.role === "member");
          const guests = (r.players ?? []).filter((p) => p.role === "guest");
          return (
            <tr key={r.id}>
              <td className="rs-num">{nums.get(r.id) ?? ""}</td>
              <td>
                {members.length > 0 ? (
                  members.map((p, i) => (
                    <div key={i}>
                      <PlayerCell p={p} />
                    </div>
                  ))
                ) : (
                  <PlayerCell p={member} />
                )}
              </td>
              <td>
                {guests.length > 0 ? (
                  guests.map((p, i) => (
                    <div key={i}>
                      <PlayerCell p={p} />
                    </div>
                  ))
                ) : (
                  <PlayerCell p={undefined} />
                )}
              </td>
              <td className="rs-contact">
                {member?.email || r.email}
                {r.phone ? ` · ${r.phone}` : ""}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function playerFor(r: Registration, role: Player["role"]): Player | undefined {
  const p = r.players?.find((x) => x.role === role);
  if (p) return p;
  // An entry without players (should not happen) still shows its name.
  if (role === "member")
    return { role, name: r.name, email: r.email, ghin: "", answers: {} };
  return undefined;
}

function PlayerCell({ p }: { p: Player | undefined }) {
  if (!p) return <span className="rs-contact">—</span>;
  return (
    <>
      <strong>{p.name}</strong>
      {p.ghin && <span className="rs-ghin"> · {p.ghin}</span>}
    </>
  );
}
