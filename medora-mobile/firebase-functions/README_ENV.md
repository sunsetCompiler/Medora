# Required configuration for these Cloud Functions

> ⚠️ **See [DEPRECATED.md](./DEPRECATED.md)** — Medora stays on the free Firebase Spark plan, so these functions are no longer deployed or part of production. This file is kept for historical reference only; the real, current configuration lives in `medora-backend/.env.local.example`.

None of this is invented — every value below must be supplied by you before deploying (if you ever choose to, on a Blaze-plan project). Nothing is hard-coded in the source.

## Secrets (never committed, never exposed to the mobile app)

Set with `firebase functions:secrets:set <NAME>` from this directory:

- `RESEND_API_KEY` — API key from a [Resend](https://resend.com) account. Required for `sendInvitationEmail` to actually deliver anything; without it, the function logs an error and marks the invitation's `emailStatus` as `"failed"` rather than pretending to send.

## Params (non-secret, set via `.env` in this directory or `firebase functions:config` — see Firebase's params docs for the current mechanism)

- `RESEND_FROM_EMAIL` — the "From" address for invitation emails, e.g. `Medora <invites@yourdomain.com>` (a bare address without a display name is automatically prefixed with "Medora " so the sender name always shows correctly). Must be a sender verified on your Resend account (Resend requires domain verification — SPF/DKIM records — before it will send as a custom domain). **Required before real launch.** If left unset, emails still send from Resend's shared `onboarding@resend.dev` address — fine for testing, but every such send is logged as a loud warning and recorded on the invitation document as `emailStatus: "sent_test_sender"` (not plain `"sent"`) specifically so this misconfiguration doesn't go unnoticed in production.
- `IOS_APP_STORE_URL` — optional. If set, invitation emails include a link to download Medora on iPhone.
- `ANDROID_PLAY_STORE_URL` — optional. If set, invitation emails include a link to download Medora on Android.

## Deploying

```
firebase deploy --only functions
```

Requires the Firebase project to be on the Blaze (pay-as-you-go) plan — Cloud Functions aren't available on the free Spark plan.
