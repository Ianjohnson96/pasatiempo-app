import Link from "next/link";
import { Avatar, Empty, JobRow, Track } from "@/components/fix-me/bits";
import Icon from "@/components/fix-me/Icon";
import InstallCard from "@/components/fix-me/InstallCard";
import QueueBoard, { QuickStep } from "@/components/fix-me/QueueBoard";
import { listSchedules, listWorkOrders } from "@/lib/maintenance/data";
import { vapidPublicKey } from "@/lib/maintenance/notify";
import { repeatEquipment, teamNow, troubleSpots, type Trouble } from "@/lib/maintenance/overview";
import { pageCtx, type PageCtx } from "@/lib/maintenance/page";
import { comingUp, dayLabel, type PlanEvent } from "@/lib/maintenance/planner";
import { inLine } from "@/lib/maintenance/queue";
import { buildReport, duration, periodRange } from "@/lib/maintenance/reports";
import { can, isActive, isOverdue } from "@/lib/maintenance/rules";
import { clubDay } from "@/lib/maintenance/track";
import type { MxPerson, Schedule, WorkOrder } from "@/lib/maintenance/types";

// Home is different for each kind of person, because each comes with a
// different question (Ian, Dec 5: "the app looks super similar for all types
// of people"):
//   - a tech (Patrick and his assistant): what do I do now? The job they're on,
//     or next up, big on the sign with Start or Done; then the queue; then the
//     recurring jobs coming up this week.
//   - an admin (Ian, Steve): is anything stuck? The counts, the jobs that
//     need a look and why, what each tech is on, and the week in numbers.
//   - everyone else, who reports: where does everything stand? The whole
//     board, their own reports marked, with "Only mine" a tap away.
export const dynamic = "force-dynamic";

const B = "/admin/fix-me";

export default async function FixMeHome({ searchParams }: { searchParams: Promise<{ mine?: string }> }) {
  const [sp, ctx] = await Promise.all([searchParams, pageCtx()]);
  // The techs plan, so their home shows the recurring jobs coming up.
  const tech = ctx.role === "tech";
  const { all, schedules, failed, now } = await load(tech);
  const notice = failed && (
    <div className="fx-notice err">
      Fix Me can&apos;t reach its database right now, so this list may be out of date. Try again in a minute; if it keeps happening, tell Ian.
    </div>
  );
  if (ctx.role === "admin") return <AdminHome ctx={ctx} all={all} notice={notice} now={now} />;
  if (tech) return <TechHome ctx={ctx} all={all} schedules={schedules} notice={notice} failed={failed} />;
  return <ReporterHome ctx={ctx} all={all} notice={notice} mineOnly={sp.mine === "1"} />;
}

/** The jobs (and, for the techs, the recurring schedules), and when they were read: "a day ago" is counted from then. */
async function load(withSchedules: boolean) {
  let all: WorkOrder[] = [];
  let schedules: Schedule[] = [];
  let failed = false;
  try {
    [all, schedules] = await Promise.all([listWorkOrders(), withSchedules ? listSchedules().catch(() => []) : Promise.resolve([])]);
  } catch {
    failed = true;
  }
  return { all, schedules, failed, now: Date.now() };
}

/* ---- Pieces every home uses ------------------------------------------------ */

function dateLine(today: string) {
  return new Date(`${today}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
}

interface Part {
  n: number;
  text: string;
  href: string;
  /** Red: urgent and late. */
  u?: boolean;
}

/** "3 new, 2 being worked on and 1 waiting", each part a link to that list. */
function Sentence({ parts }: { parts: Part[] }) {
  const list = parts.filter((p) => p.n > 0);
  return (
    <>
      {list.map((p, i) => (
        <span key={p.text}>
          {i > 0 && (i === list.length - 1 ? " and " : ", ")}
          <Link href={p.href} className={p.u ? "u" : undefined}>
            {p.n} {p.text}
          </Link>
        </span>
      ))}
    </>
  );
}

function openParts(open: WorkOrder[], today: string): Part[] {
  const count = (st: string) => open.filter((w) => w.status === st).length;
  return [
    { n: open.filter((w) => w.priority === "urgent").length, text: "urgent", href: `${B}/jobs?f=urgent`, u: true },
    { n: count("open"), text: "new", href: `${B}/jobs?f=new` },
    { n: count("in_progress"), text: "being worked on", href: `${B}/jobs?f=in_progress` },
    { n: count("on_hold"), text: "waiting", href: `${B}/jobs?f=on_hold` },
    { n: open.filter((w) => isOverdue(w, today)).length, text: "past the needed-by date", href: `${B}/jobs?f=overdue`, u: true },
  ].filter((p) => p.n > 0);
}

/** The home band: the date, a sentence, and whatever hangs off it (the sign). */
function DayBand({ today, children, sign, kind }: { today: string; children: React.ReactNode; sign?: React.ReactNode; kind: string }) {
  return (
    <section className={`fx-dayband home-${kind}${sign ? " has-sign" : ""}`} aria-label="Today">
      <div className="fx-dayband-inner">
        <div className="fx-dayband-text">
          <h1 className="date">{dateLine(today)}</h1>
          {children}
        </div>
        {sign}
      </div>
    </section>
  );
}

function Section({
  title,
  list,
  people,
  today,
  more,
  max = 6,
  quick = false,
}: {
  title: string;
  list: WorkOrder[];
  people: MxPerson[];
  today: string;
  more?: string;
  max?: number;
  /** Start / Done beside each (the techs). */
  quick?: boolean;
}) {
  if (!list.length) return null;
  return (
    <section className="fx-sec">
      <h2 className="fx-h2">
        {title} <span className="count">{list.length}</span>
        {more && list.length > max && (
          <Link className="more" href={more}>
            See all
          </Link>
        )}
      </h2>
      <div className="fx-list">
        {list.slice(0, max).map((w) =>
          quick ? (
            <div key={w.id} className="fx-qitem">
              <JobRow wo={w} people={people} today={today} />
              <QuickStep wo={w} />
            </div>
          ) : (
            <JobRow key={w.id} wo={w} people={people} today={today} />
          ),
        )}
      </div>
    </section>
  );
}

function firstName(email: string | null, people: MxPerson[]) {
  const n = people.find((p) => p.email === email)?.name ?? email ?? "";
  const f = n.split(/[\s@]/)[0];
  return f.charAt(0).toUpperCase() + f.slice(1);
}

/* ---- The tech's home: what do I do now? --------------------------------- */

function TechHome({
  ctx,
  all,
  schedules,
  notice,
  failed,
}: {
  ctx: PageCtx;
  all: WorkOrder[];
  schedules: Schedule[];
  notice: React.ReactNode;
  failed: boolean;
}) {
  const { email, today, people } = ctx;
  const open = all.filter((w) => isActive(w.status));
  const line = inLine(open);
  const inbox = open.filter((w) => w.status === "open" && w.queuePos == null);
  const working = open.filter((w) => w.status === "in_progress");
  const myJob = working.find((w) => w.assignee === email);
  const sign = myJob ?? line[0] ?? null;
  const others = working.filter((w) => w.id !== myJob?.id);
  // Waiting: theirs first.
  const waiting = open.filter((w) => w.status === "on_hold").sort((a, b) => Number(b.assignee === email) - Number(a.assignee === email));
  const fixedToday = all.filter((w) => w.status === "done" && w.assignee === email && w.doneAt && clubDay(w.doneAt) === today).length;
  // Recurring jobs in the next 7 days that haven't made their job yet (made ones are in the queue).
  const planned = comingUp(all, schedules, today, 7).filter((e) => e.kind === "planned");
  const parts = openParts(open, today);

  return (
    <>
      <DayBand
        today={today}
        kind="tech"
        sign={
          sign && (
            <div className="fx-sign">
              <p className="fx-sign-label">{myJob ? "You're on" : "Next up"}</p>
              <JobRow wo={sign} people={people} today={today} />
              <QuickStep wo={sign} />
            </div>
          )
        }
      >
        <p className="sum">
          {parts.length ? (
            <>
              Open jobs: <Sentence parts={parts} />.
            </>
          ) : (
            "Nothing open. Every job on the property is done."
          )}
          {fixedToday > 0 && ` You've fixed ${fixedToday} today.`}
        </p>
      </DayBand>
      <main className="fx-page wide">
        {notice}
        <InstallCard vapidKey={vapidPublicKey()} />
        <div className="fx-home-cols team">
          <div className="mine">
            <QueueBoard line={line} hideFirst={!myJob && !!sign} inbox={inbox} people={people} today={today} canQueue={can(ctx.role, "queue", email)} canWork />
          </div>
          <div className="line">
            <Planned planned={planned} people={people} today={today} />
            <Section title="Waiting" list={waiting} people={people} today={today} more={`${B}/jobs?f=on_hold`} />
            <Section
              title={myJob ? "Also being worked on" : "Being worked on"}
              list={others}
              people={people}
              today={today}
              quick
              more={`${B}/jobs?f=in_progress`}
            />
          </div>
          <div className="fixed">
            <Section title="Recently fixed" list={all.filter((w) => w.status === "done")} people={people} today={today} more={`${B}/jobs?f=done`} max={4} />
          </div>
        </div>
        {!failed && open.length === 0 && (
          <Empty title="Nothing open" action={{ href: `${B}/report`, label: "Report a problem" }}>
            Every job on the property is done. New reports show up here, and on your phone if alerts are on.
          </Empty>
        )}
      </main>
    </>
  );
}

function Planned({ planned, people, today }: { planned: PlanEvent[]; people: MxPerson[]; today: string }) {
  if (!planned.length) return null;
  return (
    <section className="fx-sec">
      <h2 className="fx-h2">
        Coming up this week <span className="count">{planned.length}</span>
        <Link className="more" href={`${B}/calendar`}>
          Planner
        </Link>
      </h2>
      <ul className="fx-list fx-planned">
        {planned.slice(0, 6).map((e) => (
          <li key={e.key}>
            <Link href={e.href} className="fx-row">
              <span className="day">{dayLabel(e.date, today)}</span>
              <span className="fx-row-main">
                <span className="fx-row-title">{e.title}</span>
                <span className="fx-row-meta">
                  {e.area && <span>{e.area}</span>}
                  <span>{e.who ? `For ${firstName(e.who, people)}` : "Whoever's free"}</span>
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---- The admin's home: is anything stuck? ------------------------------- */

function AdminHome({ ctx, all, notice, now }: { ctx: PageCtx; all: WorkOrder[]; notice: React.ReactNode; now: number }) {
  const { today, people } = ctx;
  const open = all.filter((w) => isActive(w.status));
  const line = inLine(open);
  const trouble = troubleSpots(all, today, now);
  const repeats = repeatEquipment(all, today);
  const techs = teamNow(all, people, today);
  const week = buildReport(all, periodRange("7d", today), today);
  const late = open.filter((w) => isOverdue(w, today)).length;
  const urgent = open.filter((w) => w.priority === "urgent").length;
  const waiting = open.filter((w) => w.status === "on_hold").length;

  const cell = (k: string, n: number, href: string, tone?: string) => (
    <Link href={href} className={`c${tone && n ? ` ${tone}` : ""}`}>
      <span className="v">{n}</span>
      <span className="k">{k}</span>
    </Link>
  );

  return (
    <>
      <DayBand
        today={today}
        kind="admin"
        sign={
          <nav className="fx-glance" aria-label="At a glance">
            {cell("Open", open.length, `${B}/jobs`)}
            {cell("Urgent", urgent, `${B}/jobs?f=urgent`, "u")}
            {cell("Late", late, `${B}/jobs?f=overdue`, "u")}
            {cell("Waiting", waiting, `${B}/jobs?f=on_hold`)}
            {cell("Fixed this week", week.fixed, `${B}/reports?period=7d`)}
          </nav>
        }
      >
        <p className="sum">
          {trouble.length
            ? `${trouble.length} ${trouble.length === 1 ? "job needs" : "jobs need"} a look.`
            : open.length
              ? "Nothing stuck. Every open job is moving."
              : "Nothing open. Every job on the property is done."}
          {repeats.length > 0 && ` ${repeats.length === 1 ? "One piece of equipment keeps" : `${repeats.length} pieces of equipment keep`} breaking.`}
        </p>
      </DayBand>
      <main className="fx-page wide">
        {notice}
        <InstallCard vapidKey={vapidPublicKey()} />
        <div className="fx-home-cols admin">
          <div className="mine">
            <TroubleList trouble={trouble} people={people} today={today} />
            {repeats.length > 0 && (
              <section className="fx-sec">
                <h2 className="fx-h2">
                  Keeps breaking <span className="count">{repeats.length}</span>
                </h2>
                <p className="fx-hint fx-sec-note">Three or more reports in 30 days: worth asking whether to repair or replace.</p>
                <ul className="fx-list fx-repeats">
                  {repeats.map((r) => (
                    <li key={r.id}>
                      <Link href={`${B}/equipment/${r.id}`} className="fx-row">
                        <span className="fx-row-main">
                          <span className="fx-row-title">{r.name}</span>
                        </span>
                        <span className="n">{r.count} jobs</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <Section title="Up next" list={line} people={people} today={today} more={`${B}/jobs?f=upnext`} max={5} />
          </div>
          <div className="line">
            <section className="fx-sec">
              <h2 className="fx-h2">The team now</h2>
              {techs.length ? (
                <ul className="fx-list fx-team">
                  {techs.map((t) => (
                    <li key={t.person.email} className="fx-tech">
                      <Avatar email={t.person.email} people={people} />
                      <div className="body">
                        <div className="who">
                          {t.person.name}
                          <span className={`st ${t.on ? "on" : "free"}`}>{t.on ? "On a job" : "Free"}</span>
                        </div>
                        {t.on ? (
                          <Link href={`${B}/wo/${t.on.number}`} className="job">
                            <span className="no">{t.on.number}</span> {t.on.title}
                          </Link>
                        ) : (
                          <span className="job quiet">{line[0] ? `Next in line: ${line[0].title}` : "Nothing in line."}</span>
                        )}
                        <span className="fx-row-meta">
                          {t.alsoOn > 0 && <span>{t.alsoOn} more started</span>}
                          <span>{t.waiting} waiting</span>
                          <span>{t.fixedToday} fixed today</span>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="fx-none">
                  No techs yet. Give Patrick and his assistant the Tech role in <Link href="/admin/people">People &amp; access</Link>.
                </p>
              )}
            </section>
            <section className="fx-sec">
              <h2 className="fx-h2">
                This week
                <Link className="more" href={`${B}/reports?period=7d`}>
                  Reports
                </Link>
              </h2>
              <dl className="fx-week">
                <div>
                  <dt>Reported</dt>
                  <dd>{week.reported}</dd>
                </div>
                <div>
                  <dt>Fixed</dt>
                  <dd>{week.fixed}</dd>
                </div>
                <div>
                  <dt>Typical fix</dt>
                  <dd>{duration(week.fixHours)}</dd>
                </div>
              </dl>
            </section>
          </div>
          <div className="fixed">
            <Section title="Recently fixed" list={all.filter((w) => w.status === "done")} people={people} today={today} more={`${B}/jobs?f=done`} max={4} />
          </div>
        </div>
      </main>
    </>
  );
}

function TroubleList({ trouble, people, today }: { trouble: Trouble[]; people: MxPerson[]; today: string }) {
  return (
    <section className="fx-sec">
      <h2 className="fx-h2">
        Needs a look <span className="count">{trouble.length}</span>
      </h2>
      {trouble.length ? (
        <ul className="fx-list fx-trouble">
          {trouble.slice(0, 8).map((t) => (
            <li key={t.wo.id} className={`k-${t.kind}`}>
              <span className="why">{t.why}</span>
              <JobRow wo={t.wo} people={people} today={today} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="fx-none">Nothing stuck: no urgent job waiting to start, nothing late, nothing unopened.</p>
      )}
    </section>
  );
}

/* ---- Everyone else: the whole board ------------------------------------- */

function ReporterHome({ ctx, all, notice, mineOnly }: { ctx: PageCtx; all: WorkOrder[]; notice: React.ReactNode; mineOnly: boolean }) {
  const { email, today, people } = ctx;
  const mine = all.filter((w) => w.reportedBy === email);
  const mineOpen = mine.filter((w) => isActive(w.status));
  const sign = mineOpen[0] ?? null;
  const shown = mineOnly ? mine : all;
  const open = shown.filter((w) => isActive(w.status));
  // In line: the queue in order, then new jobs the team hasn't queued yet.
  const queued = inLine(open);
  const inLineList = [...queued, ...open.filter((w) => w.status === "open" && !queued.includes(w))];
  const name = firstName(email, people) || "there";
  const mineParts: Part[] = [
    { n: mineOpen.filter((w) => w.status === "open").length, text: "in line", href: `${B}?mine=1` },
    { n: mineOpen.filter((w) => w.status === "in_progress").length, text: "being worked on", href: `${B}?mine=1` },
    { n: mineOpen.filter((w) => w.status === "on_hold").length, text: "waiting", href: `${B}?mine=1` },
  ].filter((p) => p.n > 0);

  return (
    <>
      <DayBand
        today={today}
        kind="reporter"
        sign={
          sign && (
            <div className="fx-sign">
              <p className="fx-sign-label">Your latest report</p>
              <JobRow wo={sign} people={people} today={today} />
              <Track wo={sign} people={people} me={email} today={today} />
            </div>
          )
        }
      >
        <p className="sum">
          Hi {name}.{" "}
          {mineOpen.length === 1 ? (
            <>
              Your report is <Link href={`${B}/wo/${mineOpen[0].number}`}>{mineParts[0]?.text ?? "open"}</Link>.
            </>
          ) : mineOpen.length > 1 ? (
            <>
              Your {mineOpen.length} open reports: <Sentence parts={mineParts} />.
            </>
          ) : (
            "Spot something broken? Send it to maintenance."
          )}
        </p>
        <Link href={`${B}/report`} className="fx-cta">
          <Icon name="plus" /> Report a problem
        </Link>
      </DayBand>
      <main className="fx-page wide">
        {notice}
        <InstallCard vapidKey={vapidPublicKey()} />
        <div className="fx-boardhead">
          <h2 className="fx-h2">{mineOnly ? "Your reports" : "What the team has on"}</h2>
          <nav className="fx-show" aria-label="Show">
            <Link href={B} aria-current={mineOnly ? undefined : "true"} scroll={false}>
              Everything
            </Link>
            <Link href={`${B}?mine=1`} aria-current={mineOnly ? "true" : undefined} scroll={false}>
              Only mine <span className="n">{mine.length}</span>
            </Link>
          </nav>
        </div>
        {mineOnly && mine.length === 0 ? (
          <Empty title="You haven't reported anything lately" action={{ href: `${B}/report`, label: "Report a problem" }}>
            When you do, it shows here with where it stands, and you get an email when it&apos;s fixed.
          </Empty>
        ) : (
          <div className="fx-lanes">
            <BoardCol title="In line" list={inLineList} people={people} today={today} me={email} empty="Nothing waiting to be started." />
            <BoardCol
              title="Being worked on"
              list={open.filter((w) => w.status === "in_progress")}
              people={people}
              today={today}
              me={email}
              empty="Nobody is on a job right now."
            />
            <BoardCol
              title="Waiting"
              list={open.filter((w) => w.status === "on_hold")}
              people={people}
              today={today}
              me={email}
              empty="Nothing waiting on parts or a vendor."
            />
            <BoardCol
              title="Recently fixed"
              list={shown.filter((w) => w.status === "done")}
              people={people}
              today={today}
              me={email}
              max={5}
              more={`${B}/jobs?f=done`}
              empty="Nothing fixed lately."
            />
          </div>
        )}
      </main>
    </>
  );
}

function BoardCol({
  title,
  list,
  people,
  today,
  me,
  empty,
  max = 8,
  more,
}: {
  title: string;
  list: WorkOrder[];
  people: MxPerson[];
  today: string;
  me: string;
  empty: string;
  max?: number;
  more?: string;
}) {
  return (
    <section className="fx-lane">
      <h3 className="fx-lane-h">
        {title} <span className="count">{list.length}</span>
      </h3>
      {list.length ? (
        <div className="fx-list">
          {list.slice(0, max).map((w) => (
            <JobRow key={w.id} wo={w} people={people} today={today} mine={w.reportedBy === me} />
          ))}
          {list.length > max && (
            <Link className="fx-lane-more" href={more ?? `${B}/jobs`}>
              {list.length - max} more
            </Link>
          )}
        </div>
      ) : (
        <p className="fx-none">{empty}</p>
      )}
    </section>
  );
}
