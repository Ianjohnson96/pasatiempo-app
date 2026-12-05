import type { EmailCopyOverrides, EmailKind } from "./email-copy";
import { alertEmail, summaryEmail, type Email } from "./email";
import type { WorkOrder } from "./types";

// A made-up job for previewing and test-sending the emails from Settings →
// Emails. Pure, so the settings screen draws the preview in the browser as an
// admin types, and the test email is the same thing.

const SAMPLE: WorkOrder = {
  id: "sample",
  number: 1042,
  title: "Ice machine leaking",
  details: "There's a puddle under it every morning.",
  areaId: null,
  areaName: "Kitchen",
  department: "clubhouse",
  spot: null,
  itemId: null,
  itemName: "Hoshizaki ice machine",
  vendorId: null,
  vendorName: null,
  priority: "normal",
  status: "open",
  holdReason: null,
  expectedOn: null,
  assignee: null,
  reportedBy: "sample",
  dueOn: null,
  timingNote: null,
  seenAt: null,
  seenBy: null,
  scheduleId: null,
  scheduledFor: null,
  createdAt: "2026-12-05T15:10:00Z",
  updatedAt: "2026-12-05T15:10:00Z",
  startedAt: null,
  doneAt: null,
  queuePos: null,
};

const CTX = { actor: "Patrick Furtado", reporter: "Kelly Chan" };

export function sampleEmail(kind: EmailKind, copy: EmailCopyOverrides, site: string): Email {
  const ctx = { ...CTX, site, copy };
  const seen = { seenAt: "2026-12-05T15:40:00Z", seenBy: "pat@sample" };
  switch (kind) {
    case "urgent":
      return alertEmail({ kind: "created", priority: "urgent" }, { ...SAMPLE, priority: "urgent", timingNote: "Before 11, when lunch prep starts" }, ctx)!;
    case "created":
      return alertEmail({ kind: "created", priority: "normal" }, SAMPLE, ctx)!;
    case "assigned":
      return alertEmail({ kind: "assigned", to: "pat@sample" }, { ...SAMPLE, assignee: "pat@sample" }, { ...ctx, actor: "Ian Johnson" })!;
    case "waiting":
      return alertEmail(
        { kind: "status", to: "on_hold" },
        {
          ...SAMPLE,
          ...seen,
          status: "on_hold",
          holdReason: "Getting parts: drain pump from the maker",
          expectedOn: "2026-12-09",
          startedAt: "2026-12-05T16:00:00Z",
        },
        ctx,
      )!;
    case "fixed":
      return alertEmail(
        { kind: "status", to: "done" },
        { ...SAMPLE, ...seen, status: "done", startedAt: "2026-12-05T16:00:00Z", doneAt: "2026-12-05T18:20:00Z" },
        { ...ctx, note: "Replaced the drain pump and cleared the line." },
      )!;
    case "stillBroken":
      return alertEmail({ kind: "status", to: "open" }, SAMPLE, { ...ctx, actor: "Kelly Chan", note: "Leaking again this morning." })!;
    case "summary":
      return summaryEmail(
        [
          {
            title: "Overdue",
            jobs: [
              {
                ...SAMPLE,
                number: 1038,
                title: "Cart barn door sticks",
                areaName: "Cart barn",
                itemName: null,
                status: "in_progress",
                assignee: "pat@sample",
                dueOn: "2026-12-03",
              },
            ],
          },
          { title: "Urgent", jobs: [] },
          { title: "Waiting", jobs: [{ ...SAMPLE, status: "on_hold", holdReason: "Getting parts", expectedOn: "2026-12-09" }] },
          { title: "New", jobs: [{ ...SAMPLE, number: 1044, title: "Light out over the 10th tee sign", areaName: "Course", itemName: null }] },
        ],
        "2026-12-05",
        (e) => (e === "pat@sample" ? "Patrick" : "Someone"),
        site,
        "daily",
        copy,
      );
  }
}
