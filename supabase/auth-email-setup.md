# Sign-in emails (password reset, invites) — Supabase setup

Staff can reset their own password from **Forgot your password?** on `/login`.
The app asks Supabase to send the email; three settings in the hub project
(whzelknn…) make it work.

## 1. An email sender (required)

Supabase's built-in sender only delivers to members of the Supabase team and
only a few emails an hour. For staff to receive resets, set up your own SMTP:

**Authentication → Emails → SMTP Settings → Enable custom SMTP**

The club uses **Resend**: host `smtp.resend.com`, port `465`, username
`resend`, password = a Resend API key, sender `noreply@pasatiempo.com` (the
domain must be verified in Resend; `app.pasatiempo.com` is only where the app
lives, so the mail domain can be `pasatiempo.com` or a subdomain of it). Any SMTP service works: Microsoft 365 (`smtp.office365.com`, port 587, a
mailbox such as `noreply@pasatiempo.com` with SMTP AUTH turned on), Resend,
SendGrid, Postmark. Set the sender name to "Pasatiempo".

## 2. The site address and allowed redirect

**Authentication → URL Configuration**

- Site URL: `https://app.pasatiempo.com`
- Redirect URLs: add `https://app.pasatiempo.com/**` (keep
  `https://pasatiempo-app.vercel.app/**` too while that address still works)

## 3. The reset email's link (recommended)

**Authentication → Emails → Templates → Reset Password**, replace the link
with:

```html
<h2>Reset your Pasatiempo password</h2>
<p>Follow this link to set a new password. It works once and expires in an hour.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/account/password">Set a new password</a></p>
<p>If you didn't ask for this, you can ignore this email.</p>
```

This link works on any device. With Supabase's default template the link only
works in the same browser that asked for the reset, which fails when someone
requests it on a computer and opens the email on their phone.

The link lands on `app/auth/confirm/route.ts`, which signs the person in and
sends them to `/account/password` to choose a new password. Requests and
completed resets show on the super admin's **Activity** page.

## 4. The invite email's link (needed for "Email invite")

People & access (`/admin/people`) has **Email invite** next to each person and
as a choice when adding someone. It uses Supabase's invite email, so it needs
the SMTP sender in step 1. Edit **Authentication → Emails → Templates →
Invite user** so its link lands on `/auth/confirm` with a token hash:

```html
<h2>You're invited to the Pasatiempo apps</h2>
<p>Follow this link to choose your password. It works once and expires in an hour.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/account/password">Choose your password</a></p>
```

Without this edit Supabase's default invite link returns the sign-in in the
part of the address after `#`, which the server never sees, and the person
lands on the sign-in page with "link expired". When an admin emails someone
who already has a sign-in, they get the Reset Password email from step 3
instead, so step 3 matters for that too.

## Sign-in links without email

**Copy sign-in link** in People & access needs none of the above: the app asks
Supabase for a one-time link (an invite for someone new, a password reset for
someone who already signs in) and shows it to copy and send by text or Teams.
It works once and expires after the project's email OTP expiry (one hour by
default; Authentication → Providers → Email). Only app admins and the super
admin can make one, for people whose apps they run; each one is logged on the
Activity page.
