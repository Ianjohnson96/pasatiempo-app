"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  age,
  compareWorkOrders,
  FILTER_LABEL,
  isActive,
  isOverdue,
  matchesFilter,
  matchesSearch,
  nameOf,
  type ListFilter,
} from "@/lib/maintenance/rules";
import { shortDate } from "@/lib/maintenance/track";
import {
  DEPARTMENT_LABEL,
  PRIORITY_LABEL,
  STATUS_LABEL,
  type Area,
  type Department,
  type MxPerson,
  type WorkOrder,
} from "@/lib/maintenance/types";
import { JobRow, standing } from "./bits";
import SearchBox from "./SearchBox";

// The Jobs tab: every job, filterable in one tap. Urgent sorts to the top.
// Phones get rows with photos; a desk screen gets a sortable table.
// Filters live in the URL (?f=new&area=…&q=…) so a link or the hub tile can
// open the list already filtered, and Back returns to the same view.
// "Up next" is the techs' line: jobs nobody has started, in the order they'll
// be taken (lib/maintenance/queue.ts).

type F = ListFilter | "overdue" | "reported" | "upnext";
const CHIPS: F[] = [
  "open",
  "reported",
  "upnext",
  "urgent",
  "new",
  "in_progress",
  "on_hold",
  "overdue",
  "done",
  "all",
];
const CHIP_LABEL: Record<F, string> = {
  ...FILTER_LABEL,
  overdue: "Overdue",
  reported: "I reported",
  upnext: "Up next",
};
const CHIP_NOUN: Record<F, string> = {
  open: "open jobs",
  reported: "jobs you reported",
  upnext: "jobs in line",
  urgent: "urgent jobs",
  new: "new jobs",
  in_progress: "jobs being worked on",
  mine: "of your jobs",
  on_hold: "waiting jobs",
  overdue: "overdue jobs",
  done: "fixed jobs",
  all: "jobs",
};
const PRIO_RANK = { urgent: 0, high: 1, normal: 2, low: 3 } as const;
const STATUS_ORDER = ["open", "in_progress", "on_hold", "done", "cancelled"];

type SortKey =
  | "default"
  | "number"
  | "title"
  | "area"
  | "priority"
  | "status"
  | "due"
  | "age";

function test(w: WorkOrder, filter: F, me: string, today: string): boolean {
  if (filter === "overdue") return isOverdue(w, today);
  if (filter === "reported") return w.reportedBy === me;
  if (filter === "upnext") return w.status === "open" && w.queuePlace != null;
  return matchesFilter(w, filter, me);
}

export default function JobList({
  jobs,
  people,
  areas,
  me,
  today,
  team,
}: {
  jobs: WorkOrder[];
  people: MxPerson[];
  areas: Area[];
  me: string;
  today: string;
  team: boolean;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const f = (sp.get("f") as F) || "open";
  const area = sp.get("area") ?? "";
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({
    key: "default",
    dir: 1,
  });

  function setParam(k: string, v: string) {
    const next = new URLSearchParams(sp.toString());
    if (v) next.set(k, v);
    else next.delete(k);
    const qs = next.toString();
    router.replace(`/admin/fix-me/jobs${qs ? `?${qs}` : ""}`, {
      scroll: false,
    });
  }

  // Keep the search in the URL a moment after typing stops, so Back and shared links keep it.
  useEffect(() => {
    if ((sp.get("q") ?? "") === q.trim()) return;
    const t = setTimeout(() => setParam("q", q.trim()), 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setParam reads the latest params itself
  }, [q]);

  const areaName = area
    ? (areas.find((a) => a.id === area)?.name ??
      DEPARTMENT_LABEL[area as Department] ??
      null)
    : null;
  const filtering = !!q.trim() || !!area;

  // Reporters mostly want their own; the team mostly wants what's new.
  const chips = team
    ? CHIPS.filter((c) => c !== "reported")
    : CHIPS.filter((c) => c !== "in_progress");
  const counts = useMemo(
    () =>
      Object.fromEntries(
        CHIPS.map((c) => [c, jobs.filter((w) => test(w, c, me, today)).length]),
      ),
    [jobs, me, today],
  );

  const shown = useMemo(() => {
    const list = jobs.filter(
      (w) =>
        test(w, f, me, today) &&
        (!area || w.areaId === area || w.department === area) &&
        matchesSearch(w, q),
    );
    if (sort.key === "default" && f === "upnext")
      return list.sort((a, b) => (a.queuePlace ?? 0) - (b.queuePlace ?? 0));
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
    return list.sort(
      (a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * sort.dir,
    );
  }, [jobs, f, area, q, sort, today, me]);

  const th = (key: SortKey, label: string) => (
    <th
      aria-sort={
        sort.key === key
          ? sort.dir === 1
            ? "ascending"
            : "descending"
          : undefined
      }
    >
      <button
        onClick={() =>
          setSort((s) => ({ key, dir: s.key === key ? (-s.dir as 1 | -1) : 1 }))
        }
      >
        {label}
        {sort.key === key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
      </button>
    </th>
  );

  return (
    <>
      <div className="fx-chips" role="toolbar" aria-label="Filter jobs">
        {chips.map((c) => (
          <button
            key={c}
            className={`fx-chip${c === "urgent" ? " red" : ""}${counts[c] === 0 && f !== c ? " zero" : ""}`}
            aria-pressed={f === c}
            onClick={() => setParam("f", c === "open" ? "" : c)}
          >
            {CHIP_LABEL[c]} <span className="n">{counts[c]}</span>
          </button>
        ))}
      </div>
      <div className="fx-search">
        <SearchBox
          value={q}
          onChange={setQ}
          placeholder="What, where, equipment or job number"
          label="Search jobs"
        />
        <select
          value={area}
          onChange={(e) => setParam("area", e.target.value)}
          aria-label="Area"
        >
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
      {filtering && (
        <p className="fx-results" role="status">
          <span>
            {shown.length} of {counts[f] ?? jobs.length} {CHIP_NOUN[f]}{" "}
            {q.trim() ? (
              <>
                {shown.length === 1 ? "matches" : "match"} &ldquo;{q.trim()}
                &rdquo;
                {areaName && <> in {areaName}</>}
              </>
            ) : (
              <>
                {shown.length === 1 ? "is" : "are"} in {areaName}
              </>
            )}
          </span>
          <button
            type="button"
            className="fx-linkbtn"
            onClick={() => {
              setQ("");
              const next = new URLSearchParams(sp.toString());
              next.delete("q");
              next.delete("area");
              const qs = next.toString();
              router.replace(`/admin/fix-me/jobs${qs ? `?${qs}` : ""}`, {
                scroll: false,
              });
            }}
          >
            Clear
          </button>
        </p>
      )}
      {f === "upnext" && !filtering && shown.length > 0 && (
        <p className="fx-results">
          <span>
            The line nobody has started yet, in the order the maintenance team
            will take it. Urgent reports join at the front.
          </span>
        </p>
      )}

      {shown.length === 0 ? (
        <div className="fx-empty">
          <strong>
            {filtering
              ? "No jobs match"
              : f === "open"
                ? "Nothing open"
                : f === "upnext"
                  ? "Nobody's waiting in line"
                  : "Nothing here"}
          </strong>
          {filtering
            ? "Try other words or another area, or look under All."
            : f === "reported"
              ? "Nothing you've reported."
              : f === "upnext"
                ? "Every job is started, waiting on something or done."
                : "All clear."}
        </div>
      ) : (
        <>
          <div className="fx-list fx-only-narrow">
            {shown.map((w) => (
              <JobRow key={w.id} wo={w} people={people} today={today} />
            ))}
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
                  <th>Where it stands</th>
                  {th("due", "Needed by")}
                  {th("age", "Reported")}
                </tr>
              </thead>
              <tbody>
                {shown.map((w) => (
                  <tr
                    key={w.id}
                    onClick={() => router.push(`/admin/fix-me/wo/${w.number}`)}
                  >
                    <td>{w.number}</td>
                    <td className="t">
                      <Link href={`/admin/fix-me/wo/${w.number}`}>
                        {w.title}
                      </Link>
                      {w.itemName && (
                        <div className="fx-hint">{w.itemName}</div>
                      )}
                    </td>
                    <td>{w.areaName ?? "—"}</td>
                    <td>
                      <span className={`fx-prio ${w.priority}`}>
                        {PRIORITY_LABEL[w.priority]}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`fx-state tone-${standing(w, people).tone}`}
                      >
                        {STATUS_LABEL[w.status]}
                      </span>
                    </td>
                    <td>
                      {w.assignee &&
                      isActive(w.status) &&
                      w.status !== "open" ? (
                        nameOf(w.assignee, people)
                      ) : w.status === "open" ? (
                        <span
                          className={w.queuePlace ? "fx-tplace" : "fx-hint"}
                        >
                          {standing(w, people).text}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className={isOverdue(w, today) ? "late" : undefined}>
                      {w.status === "on_hold" && w.expectedOn
                        ? `Expected ${shortDate(w.expectedOn)}`
                        : w.dueOn
                          ? shortDate(w.dueOn)
                          : "—"}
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
