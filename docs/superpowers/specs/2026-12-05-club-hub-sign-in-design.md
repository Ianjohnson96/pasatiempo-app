# Club Hub sign-in: design (short)

**Intent.** `/login` is the front door to every staff app. Today it's a bare
"Staff sign in" form with a mint button and no club in it. Ian wants a real
title page for the whole Club Hub, in the Lesson Book cover's cream style
(Dec 5, chosen over a full-bleed course photo; mockup approved).

**Goals.**
- `/login`: cream page, the 1929 logo, "PASATIEMPO GOLF CLUB" above a serif
  **Club Hub** title, a short brass rule, a paper card with Email, Password and
  a dark-green Sign in; "Forgot your password?" under it; footer "Staff
  sign-in for the club's apps · Est. 1929". Works on a phone.
- Same shell for `/forgot` and `/account/password` (eyebrow "Club Hub", the
  page's own title), and for the notices `/login` shows (not staff, expired
  reset link).
- Sign-in and password errors in plain English, never Supabase's raw text.

**Non-goals.** No change to how sign-in works (Supabase password sign-in,
`safeNext`, `/auth/not-staff`). The Lesson Book cover stays as it is: its own
title and its separate-password note keep the two apart.

**Approaches.** (1) Course photo title page; (2) quiet cream like the Lesson
Book. Ian picked (2).

**How (builder's calls).** One shared server component `SignInShell` with
its own scoped stylesheet (`.signin`, EB Garamond + Libre Franklin via
`components/events/fonts`), wrapping the existing forms; the forms drop their
inline styles. Messages come from a tested pure module.
