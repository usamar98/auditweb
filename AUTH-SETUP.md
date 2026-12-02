# PitchAudit signup email and Google sign-in

The current public app origin is `https://auditweb-snowy.vercel.app`. Use the same origin for `NEXT_PUBLIC_APP_URL` in Vercel Production and **Site URL** in Supabase Authentication → URL Configuration. Use the Supabase project that supplies the app's `NEXT_PUBLIC_SUPABASE_URL`, publishable key and server credential.

Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `NEXT_PUBLIC_APP_URL` for the intended Vercel environment, then **redeploy**. Next.js embeds the public values at build time and this project builds its browser connection policy from the Supabase URL. Check the deployed homepage’s `Content-Security-Policy` response header for that Supabase origin in `connect-src` before testing signup. A policy containing only `'self'` there prevents the browser from reaching hosted Auth.

## 1. Send signup and recovery emails through Resend

1. In Resend → Domains, add a **sending domain you own**, such as an owned subdomain dedicated to accounts. Publish the SPF/return-path and DKIM records shown for that domain in your DNS provider, then wait for **Verified**. The temporary Vercel address can host the app while a separate verified domain sends its email. A mailbox address or an OAuth client alone does not verify a sending domain. [Resend domain setup](https://resend.com/docs/dashboard/domains/introduction)
2. In Resend → API Keys, create a **Sending access** key restricted to that domain. Store it in your secrets manager. Choose a sender on the verified domain, for example `PitchAudit <accounts@YOUR-VERIFIED-DOMAIN>`. Disable email click tracking for Auth links to preserve the single-use confirmation and recovery URLs. [Resend API keys](https://resend.com/docs/dashboard/api-keys/introduction) · [Supabase production Auth email guidance](https://supabase.com/docs/guides/auth/auth-smtp)
3. In the intended Supabase project, enable email/password, **Allow new users to sign up**, and **Confirm email**. Then open Authentication → Email → SMTP Settings, enable custom SMTP, and save these values. [Resend's Supabase SMTP guide](https://resend.com/docs/send-with-supabase-smtp)

   | Supabase setting | Value |
   | --- | --- |
   | Sender email | Bare verified address, e.g. `accounts@YOUR-VERIFIED-DOMAIN` |
   | Sender name | `PitchAudit` |
   | Host | `smtp.resend.com` |
   | Port | `465` (TLS) |
   | Username | `resend` |
   | Password | Resend sending key from step 2 |

4. Under Email Templates, keep a link using `{{ .ConfirmationURL }}` in **Confirm signup** and **Reset password** for PitchAudit's built-in PKCE flows. You may customize the surrounding copy. Supabase owns link generation and sends the confirmation once through Resend when the user registers. Confirmed Google sign-ins use Google's sign-in flow. A project with an active **Send Email Hook** sends through that hook. Review it before choosing native SMTP. [Auth email templates](https://supabase.com/docs/guides/auth/auth-email-templates) · [Send Email Hook](https://supabase.com/docs/guides/auth/auth-hooks/send-email-hook)

The app's contact form and optional agency notifications use Resend's HTTP API. Vercel's `RESEND_API_KEY` and `EMAIL_FROM` configure those messages. Supabase stores its SMTP credential separately. Custom SMTP also enables template customization on new Free projects that use the restricted default sender. [Supabase email-template change](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier)

### Configure the same SMTP settings from a terminal

From the repository root after `npm install`, supply the following in a trusted operator shell or deployment secret store. The commands default to a read-only check. They also check whether public registration is enabled and whether an existing Send Email Hook controls delivery.

| Operator input | Where to get it |
| --- | --- |
| `--project-ref` | The intended Supabase project's 20-character Reference ID in Settings → General |
| `SUPABASE_ACCESS_TOKEN` | A Supabase Management API access token with access to that project. Check requires Auth config read. For apply, use the documented write permissions. |
| `EMAIL_FROM` | Verified bare email or `Display name <address>` |
| `RESEND_API_KEY` | Resend sending key for initial SMTP setup or deliberate rotation |

```sh
node --import tsx scripts/auth-smtp.ts --project-ref YOUR_PROJECT_REF
node --import tsx scripts/auth-smtp.ts --project-ref YOUR_PROJECT_REF --apply
```

The check reports the field names that differ. Apply patches only the required sender, transport, email-provider and confirmation settings and reads back the visible settings. A repeat apply keeps the existing SMTP credential. To rotate it, supply the new key and add `--rotate-key` to the apply command. To intentionally replace a different configured SMTP host, review the check and add `--replace-smtp`. A real signup verifies credential validity and delivery. The operator token is needed only for these commands. [Management API read permissions](https://supabase.com/docs/reference/api/v1-get-auth-service-config) · [Management API write permissions](https://supabase.com/docs/reference/api/v1-update-auth-service-config)

## 2. Connect the existing Google Web application client

1. Open the correct Google Cloud project, then Google Auth Platform → **Clients**. Open the existing **Web application** OAuth client. Under **Authorized JavaScript origins**, add `https://auditweb-snowy.vercel.app` with no path or trailing slash. Keep existing origins and redirect URIs that other apps still use. For development, add the origin actually used, such as `http://localhost:3000`, to the development client. [Google Web client setup](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid)
2. In Supabase Authentication → Sign In / Providers → **Google**, copy the displayed provider callback URL. Under Google's **Authorized redirect URIs**, add that exact value. For a standard hosted project it is `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`. If Supabase uses a custom Auth domain, copy the displayed callback for that domain. The Google callback completes the provider exchange at Supabase. PitchAudit receives the subsequent application callback at its own `/auth/callback`. [Supabase Google provider setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Google redirect URI matching](https://developers.google.com/identity/protocols/oauth2/web-server)
3. Copy the Google client **ID** and **secret** into that Supabase Google provider, enable it and save. Keep the secret in Supabase. The browser already calls `signInWithOAuth({ provider: "google" })` through the project's public Supabase client.
4. In Google Auth Platform → **Branding**, set the app name, support email and developer contact. For a public launch, provide a public homepage and privacy policy on your authorized domain and complete any domain/brand verification Google requests. Under **Data Access**, use `openid`, `https://www.googleapis.com/auth/userinfo.email`, and `https://www.googleapis.com/auth/userinfo.profile`. Under **Audience**, choose External for public users, configure test users during testing where applicable, and select **Publish app** when the public configuration is ready. Internal audience is for accounts inside your Google Workspace organization. [Supabase scopes and branding](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Google OAuth publishing states](https://developers.google.com/identity/protocols/oauth2/production-readiness/overview)

Register the specific Vercel origin above for testing. For Google brand verification, use a domain you own and can verify through Google Search Console. Hosting a Vercel subdomain does not establish ownership of `vercel.app`. [Google brand verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification)

## 3. Allow the callback URLs PitchAudit actually sends

In Supabase Authentication → URL Configuration, set **Site URL** to `https://auditweb-snowy.vercel.app`. Under **Redirect URLs**, add the following values for the public app. Paste them one per entry. The browser encodes the slash in each `next` query value as `%2F`. The optional offer carries a purchase choice through login and onboarding.

```text
https://auditweb-snowy.vercel.app/auth/callback?next=%2Fdashboard
https://auditweb-snowy.vercel.app/auth/callback?next=%2Fdashboard&offer=lifetime
https://auditweb-snowy.vercel.app/auth/callback?next=%2Fdashboard&offer=monthly
https://auditweb-snowy.vercel.app/auth/callback?next=%2Fdashboard&offer=available
https://auditweb-snowy.vercel.app/auth/callback?next=%2Fonboarding
https://auditweb-snowy.vercel.app/auth/callback?next=%2Fonboarding&offer=lifetime
https://auditweb-snowy.vercel.app/auth/callback?next=%2Fonboarding&offer=monthly
https://auditweb-snowy.vercel.app/auth/callback?next=%2Fonboarding&offer=available
https://auditweb-snowy.vercel.app/auth/callback?next=%2Freset-password
```

Google uses the dashboard variants, email signup uses the onboarding variants, and password recovery uses the last entry. Supabase appends the one-time code to the authorized URL after verification. PitchAudit exchanges it for a cookie-backed session. An offer selection continues through onboarding to billing. Initial sign-in or confirmation should finish in the same browser profile and on the same app origin where it began so the PKCE verifier cookie is available. [Supabase redirect settings](https://supabase.com/docs/guides/auth/redirect-urls) · [PKCE flow](https://supabase.com/docs/guides/auth/sessions/pkce-flow)

**Local and staging.** Point local or Vercel Preview at the dedicated staging Supabase project. Set its Site URL to the stable staging origin. In its redirect allowlist, repeat the nine paths above using the exact staging origin and the local origin you use, including port. For example, use `http://localhost:3000/auth/callback?next=%2Fonboarding`. Repeat for `http://127.0.0.1:3027` only when using that address. Add the staging and local app origins to the corresponding Google Web client and use **staging Supabase's** exact hosted provider callback. A local Next app connected to hosted Supabase still uses that hosted Google callback. An independently running local Supabase Auth instance instead uses `http://127.0.0.1:54321/auth/v1/callback`. [Supabase development callbacks](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)

## 4. Verify delivery and sign-in

| Check | Expected result |
| --- | --- |
| Register a fresh controlled address at `/register?offer=lifetime` | The page prompts the user to check their inbox. Resend → Emails shows the confirmation from the verified sender. Following its link in the same browser opens onboarding, then the selected offer in billing. |
| Request recovery at `/forgot-password` for an existing password account | The email link opens `/reset-password`. Save a new password, sign out, and sign back in with it. |
| In a fresh browser session choose **Continue with Google** at `/login?offer=monthly` | Google returns through the registered Supabase callback. The app establishes a session and preserves the monthly choice. An existing user without an offer goes to the dashboard. |
| Retry a consumed or expired signup link | An invalid callback returns to sign-in with a verification message. Start a fresh signup or recovery from the intended browser as appropriate. |

If a signup email is missing, check Supabase Auth Logs, the project's **Confirm email**, SMTP and rate-limit settings, and Resend's delivery events. An immediate session at registration usually indicates auto-confirm is enabled. A Resend rejection points to the sending key or sender domain. A message delivered with a broken destination points to the Site URL, redirect allowlist, template link, or the browser's PKCE verifier. For Google's `redirect_uri_mismatch`, compare the URI in the error to the hosted Supabase callback registered on the selected Web client. [Supabase email delivery](https://supabase.com/docs/guides/auth/auth-smtp) · [Google redirect errors](https://developers.google.com/identity/protocols/oauth2/web-server)

**When the final domain is ready**, add its origin and callback variants in Supabase and Google, attach the domain to the Vercel project, update Production `NEXT_PUBLIC_APP_URL`, and redeploy. Update Google branding and authorized domains. The hosted Google redirect URI changes only if the Supabase Auth domain changes. Allow old links to complete on their original origin during the transition, then remove obsolete entries. If the email sender domain changes too, verify it in Resend and update the Supabase SMTP sender and key.
