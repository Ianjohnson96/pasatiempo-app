# Access and Navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the access gaps found on 2026-12-04 and make the way back to the Club Hub consistent. This covers five things: Caddie Program off, a shared staff bar, a hub gate by the People list, emailed event-entry links, and a Lesson Book with its own password.

**Architecture:** Each part ships on its own, in the spec's order: D → C → A → B → E. Tasks 1–3 each ship alone, and so do Tasks 4–5 together. **Tasks 6–8 ship together**: once Task 6 moves the book onto its own session, Ian can't open it until Task 8 creates his lesson account, so don't deploy between them. The switches and gates live in `proxy.ts` and in page/layout checks. The pure rules (path matching, tokens, limits, the alias) are small `lib/` modules with vitest tests. Everything else is verified in the browser, as the project already does (see `vitest.config.ts`).

**Tech Stack:** Next.js 16 (App Router; `proxy.ts` is the middleware), React 19, Supabase (`@supabase/ssr` 0.12.3, supabase-js), Resend via `lib/mail.ts`, vitest.

**Spec:** `docs/superpowers/specs/2026-12-04-access-and-navigation-design.md`

## Global Constraints

- Work on branch `access-and-navigation`, cut from `main`. One commit per task, each ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `npm test` and `npx tsc --noEmit` pass at the end of every task. `npm run lint` passes with no new warnings.
- Database changes are `supabase/migration-*.sql` files, run once in the hub project (`whzelknnxvooguvbajap`, "pasatiempo-events") and applied with the Supabase MCP `apply_migration`.
- `/api/caddie/sms` and `/caddie/texts` keep working while the caddie program is off (STOP/HELP and the carriers' terms page).
- The lesson tables' RLS (`lesson_is_owner()`) is never weakened. Lesson data is never read through service_role in the request path.
- Resend free plan: 100 emails a day. "Find my entry" sends at most 1 per email address per event per 10 minutes, and at most 60 a day site-wide.
- New server env vars: `EVENTS_LINK_SECRET` (32+ random bytes, base64url) and `LESSON_OWNER_EMAIL` (Ian's hub email, lower-case). Add them to `.env.local` and list them for Ian to add in Vercel (Production + Preview). Never print their values in chat.
- Claude never types or sees Ian's Lesson Book password. The lesson account is created only after Ian approves it in chat (Task 8).
- Wording shown to people is exactly the copy quoted in this plan.

## Review Focus

1. **Several live entries under the member's email in one event.** "Find my entry" sends ONE email that lists a link for each. → test in Task 4 (`manageLinksEmail lists every entry`).
2. **A manage link for an entry that has since been cancelled, or whose event was deleted.** The page says "This entry is no longer active." and doesn't crash. → test in Task 5 (`resolveManaged` returns `inactive`).
3. **A valid token used under another event's address** (`/events/e/B/manage?t=<token for A>`) is refused, not shown. → test in Task 5 (`resolveManaged` returns `mismatch`).
4. **A staff member set to inactive while signed in.** Their next hub page load signs them out to `/login?notice=not-staff`. → browser check in Task 3, step 4.
5. **Lesson sign-in with the hub email typed in a different case or with spaces** still maps to the lesson account. Any other email never reaches Supabase. → test in Task 6 (`isLessonOwnerEmail`, `lessonAlias`).

---

### Task 1: Caddie Program switch (spec D)

**Files:**
- Create: `supabase/migration-caddie-switch.sql`
- Create: `lib/hub/caddie-switch.ts`, `lib/hub/caddie-switch.test.ts`
- Modify: `lib/hub/sites.ts` (add `caddieIsOn`), `proxy.ts`, `app/api/cron/caddie/route.ts`, `app/admin/page.tsx`, `components/hub/HubView.tsx`, `lib/hub/actions.ts`

**Interfaces:**
- Produces: `caddieSwitchApplies(path: string): boolean`, `caddieOnFrom(rows: { key: string; enabled: boolean }[] | null): boolean` (pure, in `caddie-switch.ts`), `caddieIsOn(): Promise<boolean>` (in `sites.ts`), and the server action `setCaddieEnabled(enabled: boolean): Promise<Result>` (in `lib/hub/actions.ts`).

- [ ] **Step 1: Write the failing tests** in `lib/hub/caddie-switch.test.ts`

```ts
describe("caddieSwitchApplies", () => {
  it.each(["/caddie", "/caddie/availability", "/caddie/join/abc", "/admin/caddie", "/admin/caddie/roster"])("covers %s", (p) =>
    expect(caddieSwitchApplies(p)).toBe(true));
  it.each(["/caddie/texts", "/caddies", "/admin", "/admin/events", "/api/caddie/sms"])("leaves %s alone", (p) =>
    expect(caddieSwitchApplies(p)).toBe(false));
});
describe("caddieOnFrom (fails closed)", () => {
  it("is off with no rows", () => expect(caddieOnFrom([])).toBe(false));
  it("is off when the table can't be read", () => expect(caddieOnFrom(null)).toBe(false));
  it("is off when the row says off", () => expect(caddieOnFrom([{ key: "caddie", enabled: false }])).toBe(false));
  it("is on only with an explicit on row", () => expect(caddieOnFrom([{ key: "caddie", enabled: true }])).toBe(true));
});
```

- [ ] **Step 2: Run it.** `npx vitest run lib/hub/caddie-switch.test.ts`. Expected: FAIL (module not found).

- [ ] **Step 3: Implement `lib/hub/caddie-switch.ts`.** Prefixes `/caddie` and `/admin/caddie`, matched on the whole path segment (`p === x || p.startsWith(x + "/")`). `/caddie/texts` is excluded.

- [ ] **Step 4: Run it.** Expected: PASS.

- [ ] **Step 5: Write `supabase/migration-caddie-switch.sql`.** Follow `migration-invitational-site.sql`: widen `sites_key_check` to `('events','mhi','sombrero','invitational','caddie')`, then `insert into hub.sites (key, label, enabled) values ('caddie','Caddie Program', false) on conflict (key) do update set enabled = false;`. Apply it with `apply_migration` (name `caddie_switch`). Check: `select key, enabled from hub.sites where key='caddie'` returns `false`.

- [ ] **Step 6: Wire it in.**
  - **`sites.ts`:** `caddieIsOn()` reads `hub.sites` (its own 30 s cache, separate from `siteIsOn`'s), and passes `null` to `caddieOnFrom` on any error.
  - **`proxy.ts`:** after `getUser()` and before the staff gate, `if (caddieSwitchApplies(internalPath) && !(await caddieIsOn()) && !(await isSuperAdmin(user?.email)))`, rewrite to `/unavailable`, the same way the site switch does.
  - **`app/api/cron/caddie/route.ts`:** right after `authorised()`, `if (!(await caddieIsOn())) return NextResponse.json({ ok: true, skipped: "switched off" });`.
  - **`app/admin/page.tsx`:** call `caddieStats()` only when `see("caddie") && await caddieIsOn()`. Pass `caddieOn` to `HubView`.
  - **`HubView.tsx`:** the Caddie tile renders only when `cad` is set (already true). For the super admin, add a "Caddie Program" switch row (`SiteSwitch`-style) that calls `setCaddieEnabled`. Show it even while the tile is hidden.
  - **`lib/hub/actions.ts`:** `setCaddieEnabled` is super-admin only, updates `hub.sites` where key = `caddie`, clears the caddie cache, and logs `site.on` / `site.off` with target `caddie`.

- [ ] **Step 7: Verify in the browser** (dev server, signed in as the super admin, then signed out):
  - **Super admin:** the hub shows no Caddie tile, and the super-admin area shows a "Caddie Program" switch set to off. `/admin/caddie` still opens for the super admin.
  - **Signed out:** `/caddie/availability` shows the "not available" page. `/caddie/texts` still shows the terms.
  - **Cron:** `curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/caddie` returns `"skipped":"switched off"`.

- [ ] **Step 8: Commit.** `feat(hub): switch the Caddie Program off (keeps STOP texts and terms page)`.

---

### Task 2: One shared staff bar (spec C)

**Files:**
- Create: `components/hub/StaffBar.tsx`
- Modify: `components/events/AppBar.tsx`, `app/admin/people/page.tsx`, `app/admin/activity/page.tsx`, `components/caddie/CaddieHeader.tsx`, `components/shootout/admin/AdminChrome.tsx` (`AdminBar`), `app/admin/fix-me/layout.tsx`, `merchandise/app/src/90-io.js:403`

**Interfaces:**
- Produces: `StaffBar({ app, home, email }: { app: string; home: string; email: string | null })`, a server component.

- [ ] **Step 1: Implement `StaffBar`.** Use the existing `.appbar` / `.appbar-inner` classes. From left to right:
  - The brand: `/logo-mark.png`, "Pasatiempo", and `app` as the sub-label, linking to `home`.
  - The spacer.
  - The `<nav aria-label="Staff">` with `<Link href="/admin" className="navlink">← Club Hub</Link>`.
  - The email, then the Sign out form posting to `/auth/signout`.

  Copy the Sign out form from `AppBar.tsx`.

- [ ] **Step 2: Use it everywhere a staff bar appears:**
  - `AppBar` with `admin` renders `<StaffBar app="Event Planner" home="/admin/events" email={email} />` plus its "All events" link, moved below the bar. The public branch (`admin` false) is unchanged.
  - People: `app="People & access" home="/admin/people"`. Activity: `app="Activity" home="/admin/activity"`. CaddieHeader: `app="Caddie Program" home="/admin/caddie"`.

  - Shootouts: `AdminBar({ email })` in `AdminChrome.tsx` renders `<StaffBar app="Shootouts" home="/admin/shootout" email={email} />` (keep the `AdminBar` export so its callers don't change; drop its own `.sho-admin-bar` markup).
  - Fix Me keeps its own phone-app header (`fx-top`, an installable home-screen app with its own theme). Only its hub link's text changes, from "Club Hub" to "← Club Hub".

  Delete each page's hand-made appbar markup.

- [ ] **Step 3: Merchandise.** In `90-io.js:403`, change the menu link text "All Pasatiempo apps" to "← Club Hub". Keep the `H.base ?` condition, so it stays hidden on a merch-only domain. The `#backHub` side link in `shell.html` already reads "Club Hub", so leave it.

- [ ] **Step 4: Verify in the browser.**
  - "← Club Hub" appears in the same place on: `/admin/events`, an event's page, `/admin/people`, `/admin/activity`, `/admin/shootout`, `/admin/fix-me` (in its own header), and `/merch` (in the name menu and the side link). Clicking it lands on `/admin`.
  - `/events`, `/events/e/<any slug>`, `/mhi`, `/sombrero`, `/invitational` and `/shootout` show no "Club Hub" text (`find "Club Hub"` returns nothing).
  - Screenshot two of the staff pages side by side.

- [ ] **Step 5: Commit.** `feat(hub): one shared staff bar with ← Club Hub on every staff app`.

---

### Task 3: Hub gate by People list (spec A)

**Files:**
- Create: `app/auth/not-staff/route.ts`
- Modify: `app/admin/layout.tsx`, `app/account/password/page.tsx`, `app/login/page.tsx`

**Interfaces:**
- Consumes: `getPerson()`, `signedInEmail()` from `lib/hub/access.ts`.

- [ ] **Step 1: Write `app/admin/layout.tsx`** as an async server component. Before rendering children: `const p = await getPerson(); if (!p) redirect((await signedInEmail()) ? "/auth/not-staff" : "/login");`. Keep the `globals.css` import.

- [ ] **Step 2: Implement the `GET` route in `app/auth/not-staff/route.ts`.**
  - If `getPerson()` returns a person, redirect to `/admin`. This means a link to this route can't sign real staff out.
  - Otherwise call `createClient().auth.signOut()` and redirect to `/login?notice=not-staff`.

  Use the same cookie-carrying pattern as `app/auth/signout/route.ts`.

- [ ] **Step 3: Add the gate to the other two pages.** In `app/account/password/page.tsx`, apply the same check as Step 1. In `app/login/page.tsx`, when `notice === "not-staff"`, pass the exact notice "This login isn't set up for the Club Hub. Ask the super admin if you need access." to `StaffLogin`.

- [ ] **Step 4: Verify in the browser.** Test with a throwaway People row (`hub.people`, active) whose Auth user was created with the admin API:
  - Signed in, it reaches `/admin`.
  - Set `active=false` in SQL and reload `/admin`: it lands on `/login` with the notice, and is signed out (going back to `/admin` asks for sign-in).
  - Delete the throwaway user and row afterwards.

  Then confirm the super admin still reaches `/admin`, and that a GET to `/auth/not-staff` while signed in as the super admin bounces to `/admin` without signing out.

- [ ] **Step 5: Commit.** `feat(hub): only active people on the People list reach the Club Hub`.

---

### Task 4: Manage-link tokens, limits and emails (spec B, pure parts)

**Files:**
- Create: `lib/events/manage-link.ts`, `lib/events/manage-link.test.ts`, `lib/events/link-limits.ts`, `lib/events/link-limits.test.ts`, `supabase/migration-event-manage-links.sql`
- Modify: `lib/events/registration-email.ts`, `lib/events/tournament-email.ts`, `lib/events/registration-email.test.ts`, `lib/events/tournament-email.test.ts`

**Interfaces:**
- Produces:
  - `signManageToken(regId: string, secret: string): string` and `verifyManageToken(token: string, secret: string): string | null` (returns the regId).
  - `manageUrl(origin: string, slug: string, regId: string, secret: string): string`, which returns `${origin}/events/e/${slug}/manage?t=${token}`.
  - `linkRequestDecision(a: { lastForThisEmailAndEvent: Date | null; sentInLast24h: number; now: Date }): "send" | "cooldown" | "cap"`, plus `LINK_COOLDOWN_MS = 600_000` and `LINK_DAILY_CAP = 60`.
  - `manageLinksEmail(event: EventRec, to: string, links: { label: string; url: string }[]): Mail`.
  - The changed meaning of `signupEmail(event, reg, status, manageUrl)` and `teamEmails(event, players, teamAnswers, status, manageUrl)`: the last argument is now the private manage URL. `teamEmails` gives it to `players[0]` only. Every other player's email has `manage: null`, plus the line "To change or withdraw, ask {players[0].name} or the golf shop."

- [ ] **Step 1: Write the failing tests.**

```ts
// manage-link.test.ts
const S = "test-secret-0123456789abcdef";
it("round-trips", () => expect(verifyManageToken(signManageToken("reg-1", S), S)).toBe("reg-1"));
it("rejects a changed id", () => { const t = signManageToken("reg-1", S); expect(verifyManageToken(t.replace("reg-1", "reg-2"), S)).toBeNull(); });
it("rejects another secret", () => expect(verifyManageToken(signManageToken("reg-1", S), S + "x")).toBeNull());
it.each(["", "junk", "a.b.c", "reg-1."])("rejects %j", (t) => expect(verifyManageToken(t, S)).toBeNull());
it("refuses to sign with no secret", () => expect(() => signManageToken("reg-1", "")).toThrow());
it("builds the URL", () => expect(manageUrl("https://x.test", "shootout", "reg-1", S)).toMatch(/^https:\/\/x\.test\/events\/e\/shootout\/manage\?t=reg-1\./));

// link-limits.test.ts
const now = new Date("2026-12-04T18:00:00Z");
it("sends the first time", () => expect(linkRequestDecision({ lastForThisEmailAndEvent: null, sentInLast24h: 0, now })).toBe("send"));
it("holds within 10 minutes", () => expect(linkRequestDecision({ lastForThisEmailAndEvent: new Date(now.getTime() - 599_000), sentInLast24h: 0, now })).toBe("cooldown"));
it("sends after 10 minutes", () => expect(linkRequestDecision({ lastForThisEmailAndEvent: new Date(now.getTime() - 600_000), sentInLast24h: 0, now })).toBe("send"));
it("stops at the daily cap", () => expect(linkRequestDecision({ lastForThisEmailAndEvent: null, sentInLast24h: 60, now })).toBe("cap"));

// registration-email.test.ts (add)
it("manageLinksEmail lists every entry", () => {
  const m = manageLinksEmail(ev, "pat@x.test", [{ label: "Saturday", url: "https://u/1" }, { label: "Sunday", url: "https://u/2" }]);
  expect(m.to).toBe("pat@x.test"); expect(m.html).toContain("https://u/1"); expect(m.html).toContain("https://u/2");
});
// tournament-email.test.ts (add)
it("only the entering member's email carries the manage link", () => {
  const mails = teamEmails(ev, players, {}, "confirmed", "https://u/manage?t=abc");
  expect(mails[0].html).toContain("https://u/manage?t=abc");
  for (const m of mails.slice(1)) { expect(m.html).not.toContain("manage?t="); expect(m.html).toContain(`ask ${players[0].name} or the golf shop`); }
});
```

Use the existing fixtures in each test file for `ev` and `players`.

- [ ] **Step 2: Run them.** `npx vitest run lib/events`. Expected: the new tests FAIL.

- [ ] **Step 3: Implement.**
  - The token is `${regId}.${base64url(hmacSha256(secret, regId))}`, using `node:crypto`. Split on the **last** `.`. Compare with `timingSafeEqual` after a length check.
  - `manageLinksEmail` uses `renderEmail`, with the subject "Your link to manage your entry – {event.title}", the intro "Here's the private link to change or cancel your entry. Don't forward this email: anyone with the link can change your entry.", and one button per link.

- [ ] **Step 4: Run them.** Expected: all of `npm test` passes.

- [ ] **Step 5: Write `supabase/migration-event-manage-links.sql`.** Create `events.link_requests (id bigserial pk, email text not null, event_id uuid not null references events.events(id) on delete cascade, sent_at timestamptz not null default now())`, an index on `(email, event_id, sent_at desc)` and one on `(sent_at)`, and enable RLS with no policies (service_role only, like the rest of `events`). Apply it with `apply_migration` (name `event_manage_links`).

- [ ] **Step 6: Commit.** `feat(events): signed manage links, lookup limits, member-only link in team emails`.

---

### Task 5: Event self-service by link (spec B, flow)

**Files:**
- Create: `app/events/e/[slug]/manage/page.tsx`, `components/events/FindMyEntry.tsx`, `lib/events/managed.ts`, `lib/events/managed.test.ts`
- Modify: `lib/events/actions.ts` (lines ~588–700 for emails, ~906–1186 for self-service), `components/events/ManageRegistration.tsx`, `app/events/e/[slug]/page.tsx:276`

**Interfaces:**
- Consumes: everything Task 4 produces.
- Produces:
  - `resolveManaged(a: { tokenRegId: string | null; reg: { event_id: string; status: string } | null; event: { id: string; slug: string } | null; slug: string }): "ok" | "bad-link" | "inactive" | "mismatch"` (pure, in `managed.ts`).
  - The server actions `requestManageLinks(slug: string, email: string): Promise<{ ok: true; message: string }>`, `updateMyRegistration(token: string, input: MyRegistrationEdit)`, `cancelMyRegistration(token: string)` and `dropMySlot(token: string, slotId: string)`, all returning `{ ok: boolean; error?: string }`.
  - `loadManaged(token: string, slug: string): Promise<{ state: ReturnType<typeof resolveManaged>; event?: EventRec; registration?: MyRegistration }>`.

- [ ] **Step 1: Write the failing tests** in `managed.test.ts`:
  - no `tokenRegId` → `"bad-link"`;
  - `reg` null → `"inactive"`;
  - `reg.status "cancelled"` → `"inactive"`;
  - `event` null → `"inactive"`;
  - `event.slug !== slug` → `"mismatch"`;
  - `reg.event_id !== event.id` → `"mismatch"`;
  - the happy path → `"ok"`.

- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement `resolveManaged`.** **Step 4: Run them.** Expected: PASS.

- [ ] **Step 5: Rework the server actions in `lib/events/actions.ts`.**
  - **Confirmation emails.** `sendTeamConfirmation`, the non-team confirmation in `register`, and `promoteWaitlist` build `manageUrl(origin, slug, regId, EVENTS_LINK_SECRET)` and pass it in place of `eventPageUrl`. Factor `eventOrigin()` out of `eventPageUrl`. With no origin, or no secret, the email goes without a link (log a warning).
  - **`requestManageLinks`:**
    - Normalise the email.
    - Find the event, then its non-cancelled registrations with `email = e`. That's the entering member only, because `registrations.email` holds the member.
    - Read `link_requests` for the last send for (email, event) and the count in the last 24 h.
    - Act on `linkRequestDecision`: `"cap"` → message "We can't send links right now. Please email the golf shop." Otherwise the message is always "If that email has an entry for this event, we've sent a link to it. Check your inbox (and spam folder)."
    - Send (and insert a `link_requests` row) only when the decision is `"send"` and there is at least one entry. One email per request, built with `manageLinksEmail`, with one link per entry; the label is the slot labels, or the team name, or "Your entry".
  - **Changing an entry.** `updateMyRegistration`, `cancelMyRegistration` and `dropMySlot` take `token`, get the regId from `verifyManageToken`, and load the registration and **its own event by `reg.event_id`**. The deadline lock (`selfServiceError` / `signupPhase`) is computed from that event, never from a caller's slug. Delete the email-match checks and `deadlineLock(supa, slug)`.
  - **Delete `lookupMyRegistrations`.**

- [ ] **Step 6: Split the UI.**
  - `FindMyEntry.tsx` (client) is the email box plus a "Send my link" button calling `requestManageLinks`. It shows only the returned message.
  - `ManageRegistration.tsx` keeps its edit, cancel and drop-a-date UI (and `TeamRegistration`). Its props become `{ event: EventRec; token: string; registration: MyRegistration }`, with the email field and the lookup state removed.
  - The event page's `#manage` block renders `<FindMyEntry slug={event.slug} />`.
  - `manage/page.tsx` calls `loadManaged(t, slug)`:
    - `"ok"` → `ManageRegistration` inside the event's normal page shell (heading "Manage your entry");
    - `"inactive"` → "This entry is no longer active.";
    - `"bad-link"` or `"mismatch"` → "This link doesn't work. Use “Find my entry” on the event page to get a new one.", linking to `/events/e/${slug}#manage`.

    Add `robots: { index: false }`.

- [ ] **Step 7: Verify in the browser.** Use a test event and a sign-up with your own address. Watch the dev logs for mail if Resend isn't wired locally.
  - Registering sends a confirmation whose link opens `/manage` and shows the entry.
  - Editing and cancelling there work.
  - "Find my entry" with that email shows the generic message and sends one email with one link. With a stranger's email it shows the same message and sends nothing. A second request within 10 minutes shows the same message and sends nothing.
  - Swapping the slug in a manage URL shows "This link doesn't work…".
  - A tournament team: only the member's email carries the link, and the guest's email says to ask the member or the golf shop.

- [ ] **Step 8: Commit.** `feat(events): members manage entries by emailed link; deadline uses the entry's own event`.

---

### Task 6: Lesson Book session on its own account (spec E, core)

**Files:**
- Create: `lib/lessons/owner.ts`, `lib/lessons/owner.test.ts`
- Modify: `lib/lessons/db.ts`, `lib/lessons/auth.ts`, `proxy.ts`, `lib/hub/apps.ts`, `app/admin/page.tsx`, `components/hub/HubView.tsx`, `app/admin/people/page.tsx` (if it lists `lessons`), `app/lessons/export/route.ts`

**Interfaces:**
- Produces:
  - `LESSON_COOKIE = "sb-lessons-auth"`.
  - `isLessonOwnerEmail(typed: string, ownerEmail: string | undefined): boolean`.
  - `lessonAlias(email: string): string` (in `owner.ts`, pure).
  - `lessonBookClient(): Promise<SupabaseClient>` (same name and same async shape as today, now on the lesson cookie; callers write `(await lessonBookClient()).auth…`).
  - `getLessonViewer(): Promise<LessonViewer | null>`. `requireLessonBook()` redirects to `/lessons` when there's no viewer. `assertLessonBook()` throws `AccessError` when there's no viewer.

- [ ] **Step 1: Write the failing tests** in `owner.test.ts`:
  - `lessonAlias("Ian@Pasatiempo.com ")` → `"ian+lessons@pasatiempo.com"`;
  - `lessonAlias("a+b@x.test")` → `"a+b+lessons@x.test"`;
  - `lessonAlias("nope")` throws;
  - `isLessonOwnerEmail(" IAN@pasatiempo.com", "ian@pasatiempo.com")` → `true`;
  - `isLessonOwnerEmail("other@pasatiempo.com", "ian@pasatiempo.com")` → `false`;
  - `isLessonOwnerEmail("ian@pasatiempo.com", undefined)` → `false`.

  Use these placeholder addresses; the real one comes from `LESSON_OWNER_EMAIL`.

- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement `owner.ts`.** **Step 4: Run them.** Expected: PASS.

- [ ] **Step 5: Move the Lesson Book onto its own session.**
  - **`lib/lessons/db.ts`:** `lessonBookClient()` becomes `createServerClient(url, anon, { cookieOptions: { name: LESSON_COOKIE }, cookies: … })`, with the same cookie adapter as `lib/supabase/server.ts`. Update the file's comment.
  - **`lib/lessons/auth.ts`:** `getLessonViewer()` takes the user from `lessonBookClient()`; null if none. It confirms ownership with `select user_id from lesson_owners limit 1` through that client (RLS returns the row only to the owner) and returns `{ email: LESSON_OWNER_EMAIL }`. Drop the `requireApp` / `assertApp` imports.
  - **`proxy.ts`:** for `/lessons` paths, also create a second server client with `cookieOptions: { name: LESSON_COOKIE }` (on the same `response`) and call `auth.getUser()`, so the lesson session's refreshed cookies are written.
  - **Remove `lessons` from `APPS`** in `lib/hub/apps.ts`, and fix the type errors this causes (`AppKey` uses).
  - **The hub:** delete `lessonStats()` and the `lsn` prop. `HubView` shows the Lesson Book tile when `isSuper`, with no stats, linking to `/lessons` with the description "Your teaching book. Has its own password."
  - **`app/lessons/export/route.ts`:** keep `assertLessonBook()`; its new meaning applies automatically.

- [ ] **Step 6: Verify.** `npx tsc --noEmit` and `npm test` pass. Signed in to the hub only, `/lessons/ledger` redirects to `/lessons`. (The cover page arrives in Task 7; until then `/lessons` may error, which is expected.)

- [ ] **Step 7: Commit.** `feat(lessons): lesson book runs on its own session, separate from the hub`.

---

### Task 7: Lesson Book cover, sign-in and password (spec E, screens)

**Files:**
- Create: `components/lessons/LessonCover.tsx`, `lib/lessons/session-actions.ts`, `app/lessons/signout/route.ts`, `app/lessons/auth/confirm/route.ts`, `app/lessons/password/page.tsx`, `components/lessons/LessonPasswordForm.tsx`
- Modify: `app/lessons/page.tsx`, `components/lessons/LessonsHeader.tsx`

**Interfaces:**
- Consumes: `lessonAlias`, `isLessonOwnerEmail`, `lessonBookClient`, `getLessonViewer` (Task 6), and `sendMail` (`lib/mail.ts`).
- Produces the server actions `signInToLessonBook(email: string, password: string): Promise<{ ok: boolean; error?: string }>`, `requestLessonPasswordLink(email: string): Promise<{ ok: true }>` and `setLessonPassword(password: string): Promise<{ ok: boolean; error?: string }>`.

- [ ] **Step 1: Write the server actions** in `session-actions.ts`.
  - **`signInToLessonBook`:** if `!isLessonOwnerEmail(email, LESSON_OWNER_EMAIL)`, return `{ ok: false, error: "That email and password don't match." }` without calling Supabase. Otherwise call `(await lessonBookClient()).auth.signInWithPassword({ email: lessonAlias(email), password })` and return the same error text on failure.
  - **`requestLessonPasswordLink`:** always returns `{ ok: true }`. Only for the owner's email: call `createHubClient().auth.admin.generateLink({ type: "recovery", email: lessonAlias(email) })`, take `properties.hashed_token`, and email `${origin}/lessons/auth/confirm?token_hash=${hashed}&type=recovery` to the **typed (real) email** with the subject "Set your Lesson Book password". Resolve the origin with `resolveOrigin`, as `lib/hub/password.ts` does. Log activity `lessons.password_link`.
  - **`setLessonPassword`:** requires `getLessonViewer()` and a password of at least 8 characters ("Passwords need at least 8 characters."), then `(await lessonBookClient()).auth.updateUser({ password })`.

- [ ] **Step 2: Add the routes.**
  - **`app/lessons/auth/confirm/route.ts` (GET):** `verifyOtp({ type: "recovery", token_hash })` on a lesson-cookie client that writes to the response, then redirect to `/lessons/password`. On failure, redirect to `/lessons?link=expired`.
  - **`app/lessons/signout/route.ts` (POST):** `(await lessonBookClient()).auth.signOut()`, then redirect to `/lessons`. This clears only `sb-lessons-auth`.

- [ ] **Step 3: Build the screens.**
  - **`app/lessons/page.tsx`:** `const viewer = await getLessonViewer()`. With no viewer, render `<LessonCover expired={link === "expired"} />`; otherwise the current dashboard, unchanged.
  - **`LessonCover`:** uses the club logo, the title "Lesson Book", and email and password fields. The note under the button reads "Uses your club email with your Lesson Book password, not your Club Hub password." Include a "Forgot or never set your password?" control that calls `requestLessonPasswordLink` and then shows "If that's the Lesson Book's email, a link is on its way." When `expired`: "That link has expired or was already used. Ask for a new one below."
  - **`/lessons/password`:** requires a viewer and renders `LessonPasswordForm`, which on success goes to `/lessons`.
  - **`LessonsHeader`:** the brand links to `/lessons`, not `/admin`. Sign out posts to `/lessons/signout`. There is no "← Club Hub" link here; the Lesson Book is separate by design.

- [ ] **Step 4: Verify in the browser** (before Task 8 there is no lesson account):
  - `/lessons` shows the cover while signed in to the hub.
  - Signing in with a non-owner email shows "That email and password don't match.", and the network panel shows no request to Supabase auth.
  - "Forgot…" with a non-owner email shows the same message and sends nothing.

- [ ] **Step 5: Commit.** `feat(lessons): cover page with its own sign-in, password link and sign-out`.

---

### Task 8: Lesson account cutover (spec E, needs Ian)

**Files:**
- Create: `scripts/create-lesson-account.mjs` (run once; deleted in Step 6)
- Modify: `CLAUDE.md` (add a "Lesson Book login" note), `.env.local` (`LESSON_OWNER_EMAIL`)

- [ ] **Step 1: Ask Ian in chat for approval.** "Create the Lesson Book account `<alias>` (no password; you'll set it from an email)?" Wait for a clear yes.

- [ ] **Step 2: Create the account.** The script reads `.env.local`, calls `auth.admin.createUser({ email: lessonAlias(LESSON_OWNER_EMAIL), email_confirm: true })`, and prints only the new user id. Run it with `node scripts/create-lesson-account.mjs`. Expected: one UUID.

- [ ] **Step 3: Ian sets his password.** He opens `/lessons`, uses "Forgot or never set your password?", follows the email and sets a password. Wait for him to say it's done.

- [ ] **Step 4: Move the owner.** In SQL, `update public.lesson_owners set user_id = '<new id>' where user_id = (select id from auth.users where lower(email) = '<LESSON_OWNER_EMAIL>');`. Expected: 1 row. Check with `select count(*) from public.lesson_owners` (expected 1).

- [ ] **Step 5: Verify with Ian.**
  - He signs in on the cover with his club email and the new password, and sees his dashboard with real data.
  - His hub password on the cover fails.
  - Signed out of the Lesson Book but still in the hub, `/lessons/clients` shows the cover.
  - The nightly calendar sync still runs (`/api/cron/lessons` with `CRON_SECRET` returns `ok: true`).

- [ ] **Step 6: Clean up and record.** Delete the script. In `CLAUDE.md`, add three lines: the Lesson Book signs in on its own cookie (`sb-lessons-auth`) under the alias `<local>+lessons@<domain>`; `LESSON_OWNER_EMAIL` and `EVENTS_LINK_SECRET` are required env vars; the Caddie Program is switched off at `hub.sites`/`caddie`. Commit: `docs: lesson book login, env vars and caddie switch`.
