# Club Hub sign-in Implementation Plan

**Goal:** A cream, branded Club Hub sign-in shared by `/login`, `/forgot` and `/account/password`.
**Spec:** `docs/superpowers/specs/2026-12-05-club-hub-sign-in-design.md`

### Task 1: Plain-English messages
- Create `lib/hub/auth-messages.ts`: `signInErrorText(err: { code?: string; status?: number; message?: string } | null): string` and `passwordErrorText(err)`, plus `auth-messages.test.ts`.
- Cases: `invalid_credentials` → "That email and password don't match. Try again, or reset your password below."; `email_not_confirmed` → invite not finished; status 429 / `over_request_rate_limit` → "Too many tries…"; no status (network) → "Couldn't reach the club's server…"; anything else → generic. Password: `same_password`, `weak_password`, generic.

### Task 2: Shell and pages
- Create `components/hub/SignInShell.tsx` (`{ eyebrow?, title, children }`) and `app/signin.css` (scoped `.signin`; `body:has(.signin)` for margin and background).
- `app/login/page.tsx` wraps `StaffLogin` (form only, uses `signInErrorText`); metadata title "Sign in · Club Hub".
- `app/forgot/page.tsx` becomes a server page wrapping a new client `ForgotForm`.
- `app/account/password/page.tsx` wraps `PasswordForm` (form only, uses `passwordErrorText`).

### Task 3: Verify and ship
- `npx tsc --noEmit`, `npm test`; check `/login` (plus notices), `/forgot` (both states) and `/account/password` at desktop and phone width; commit; PR.
