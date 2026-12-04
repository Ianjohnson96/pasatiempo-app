"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { age, compareWorkOrders, FILTER_LABEL, initials, isActive, isOverdue, matchesFilter, matchesSearch, nameOf, type ListFilter } from "@/lib/maintenance/rules";
import { DEPARTMENT_LABEL, PRIORITY_LABEL, STATUS_LABEL, type Area, type Department, type MxPerson, type WorkOrder } from "@/lib/maintenance/types";
import { SeenMark, whereItStands } from "./bits";
import Icon from "./Icon";

// The Jobs tab: every job, filterable in one tap. Urgent sorts to the top.
// Phones get rows with photos; a desk screen gets a sortable table.
// Filters live in the URL (?f=new&area=…&q=…) so a link or the hub tile can
// open the list already filtered, and Back returns to the same view.

type F = ListFilter | "overdue" | "reported";
const CHIPS: F[] = ["open", "urgent", "new", "in_progress", "on_hold", "overdue", "reported", "done", "all"];
const CHIP_LABEL: Record<F, string> = { ...FILTER_LABEL, overdue: "Overdue", reported: "I reported" };
const PRIO_RANK = { urgent: 0, high: 1, normal: 2, low: 3 } as const;
const STATUS_ORDER = ["open", "in_progress", "on_hold", "done", "cancelled"];

type SortKey = "default" | "number" | "title" | "area" | "priority" | "status" | "due" | "age";

function test(w: WorkOrder, filter: F, me: string, today: string): boolean {
  if (filter === "overdue") return isOverdue(w, today);
  if (filter === "reported") return w.reportedBy === me;
  return matchesFilter(w, filter, me);
}

export default function JobList({ jobs, people, areas, me, today, team }: { jobs: WorkOrder[]; people: MxPerson[]; areas: Area[]; me: string; today: string; team: boolean }) {
  const router = useRouter();
  const sp = useSearchParams();
  const f = (sp.get("f") as F) || "open";
  const area = sp.get("area") ?? "";
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "default", dir: 1 });

  function setParam(k: string, v: string) {
    const next = new URLSearchParams(sp.toString());
    if (v) next.set(k, v);
    else next.delete(k);
    const qs = next.toString();
    router.replace(`/admin/fix-me/jobs${qs ? `?${qs}` : ""}`, { scroll: false });
  }

  // Reporters mostly want their own; the team mostly wants what's new.
  const chips = team ? CHIPS.filter((c) => c !== "reported") : CHIPS.filter((c) => c !== "in_progress");
  const counts = useMemo(() => Object.fromEntries(CHIPS.map((c) => [c, jobs.filter((w) => test(w, c, me, today)).length])), [jobs, me, today]);

  const shown = useMemo(() => {
    const list = jobs.filter((w) => test(w, f, me, today) && (!area || w.areaId === area || w.department === area) && matchesSearch(w, q));
    if (sort.key === "default") return list.sort(compareWorkOrders(today));
    const val = (w: WorkOrder): string | number => {
      switch (sort.key) {
        case "number":
          return w.number;
        case "title":
          return w.title.toLowerCase();
        case "area":
          return w.areaName ?? "~";
        case "priority":
          return PRIO_RANK[w.priority];
        case "status":
          return STATUS_ORDER.indexOf(w.status);
        case "due":
          return w.dueOn ?? "9999";
        case "age":
          return w.createdAt;
        default:
          return 0;
      }
    };
    return list.sort((a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * sort.dir);
  }, [jobs, f, area, q, sort, today, me]);

  const th = (key: SortKey, label: string) => (
    <th aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
      <button onClick={() => setSort((s) => ({ key, dir: s.key === key ? ((-s.dir) as 1 | -1) : 1 }))}>
        {label}
        {sort.key === key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
      </button>
    </th>
  );

  return (
    <>
      <div className="fx-chips" role="toolbar" aria-label="Filter jobs">
        {chips.map((c) => (
          <button key={c} className={`fx-chip${c === "urgent" ? " red" : ""}`} aria-pressed={f === c} onClick={() => setParam("f", c === "open" ? "" : c)}>
            {CHIP_LABEL[c]} <span className="n">{counts[c]}</span>
          </button>
        ))}
      </div>
      <div className="fx-search">
        <input
          type="search"
          placeholder="Search: cart 42, ice machine, #1042"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onBlur={() => setParam("q", q.trim())}
          aria-label="Search jobs"
        />
        <select value={area} onChange={(e) => setParam("area", e.target.value)} aria-label="Area">
          <option value="">All areas</option>
          {(Object.keys(DEPARTMENT_LABEL) as Department[]).map((d) => (
            <optgroup key={d} label={DEPARTMENT_LABEL[d]}>
              <option value={d}>All of {DEPARTMENT_LABEL[d]}</option>
              {areas
                .filter((a) => a.department === d)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>

      {shown.length === 0 ? (
        <div className="fx-empty">
          <strong>{f === "open" && !q && !area ? "Nothing open" : "No jobs match"}</strong>
          {q || area ? "Try clearing the search or the area." : f === "reported" ? "Nothing you've reported." : "All clear."}
        </div>
      ) : (
        <>
          <div className="fx-list fx-only-narrow">
            {shown.map((w) => {
              const late = isOverdue(w, today);
              return (
                <Link key={w.id} href={`/admin/fix-me/wo/${w.number}`} className={`fx-row${w.priority === "urgent" && isActive(w.status) ? " urgent" : ""}`}>
                  {w.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL; next/image would cache it
                    <img className="fx-thumb" src={w.thumb} alt="" loading="lazy" />
                  ) : (
                    <span className="fx-thumb">
                      <Icon name={w.scheduleId ? "repeat" : "wrench"} />
                    </span>
                  )}
                  <span className="fx-row-main">
                    <span className="fx-row-title">{w.title}</span>
                    <span className="fx-row-meta">
                      <span>#{w.number}</span>
                      {w.areaName && <span>{w.areaName}</span>}
                      {w.dueOn && isActive(w.status) ? (
                        <span className={late ? "late" : undefined}>{late ? "Overdue" : w.dueOn === today ? "Needed today" : `By ${Number(w.dueOn.slice(5, 7))}/${Number(w.dueOn.slice(8))}`}</span>
                      ) : (
                        <span>{age(w.createdAt)} ago</span>
                      )}
                    </span>
                    {whereItStands(w, people) && <span className="fx-row-stands">{whereItStands(w, people)}</span>}
                  </span>
                  <span className="fx-row-side">
                    {(w.priority === "urgent" || w.priority === "high") && isActive(w.status) && <span className={`fx-prio ${w.priority}`}>{PRIORITY_LABEL[w.priority]}</span>}
                    <span className={`fx-status ${w.status}`}>{STATUS_LABEL[w.status]}</span>
                    {w.status === "open" && <SeenMark wo={w} people={people} />}
                    {w.assignee && w.status === "in_progress" && (
                      <span className="fx-avatar" title={`${nameOf(w.assignee, people)} is on it`}>
                        {initials(nameOf(w.assignee, people))}
                      </span>
                    )}
                  </span>
                </Link>
              );
            })}
          </div>
          <div className="fx-only-wide">
            <table className="fx-table">
              <thead>
                <tr>
                  {th("number", "#")}
                  {th("title", "Job")}
                  {th("area", "Area")}
                  {th("priority", "Priority")}
                  {th("status", "Status")}
                  <th>On it</th>
                  {th("due", "Needed by")}
                  {th("age", "Reported")}
                </tr>
              </thead>
              <tbody>
                {shown.map((w) => (
                  <tr key={w.id} onClick={() => router.push(`/admin/fix-me/wo/${w.number}`)}>
                    <td>{w.number}</td>
                    <td className="t">
                      <Link href={`/admin/fix-me/wo/${w.number}`}>{w.title}</Link>
                      {w.itemName && <div className="fx-hint">{w.itemName}</div>}
                    </td>
                    <td>{w.areaName ?? "—"}</td>
                    <td>
                      <span className={`fx-prio ${w.priority}`}>{PRIORITY_LABEL[w.priority]}</span>
                    </td>
                    <td>
                      <span className={`fx-status ${w.status}`}>{STATUS_LABEL[w.status]}</span>
                    </td>
                    <td>
                      {w.assignee && isActive(w.status) ? (
                        nameOf(w.assignee, people)
                      ) : w.status === "open" ? (
                        <span className="fx-hint">{w.seenAt ? `Seen by ${nameOf(w.seenBy, people)}` : "Not seen yet"}</span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className={isOverdue(w, today) ? "late" : undefined}>
                      {w.status === "on_hold" && w.expectedOn ? `Expected ${w.expectedOn}` : (w.dueOn ?? "—")}
                    </td>
                    <td>{age(w.createdAt)} ago</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
