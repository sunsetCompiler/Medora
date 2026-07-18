# This directory is NOT part of Medora's production path

Medora runs on the Firebase **Spark** (free) plan. Cloud Functions
require the paid **Blaze** plan to deploy at all, so nothing in this
directory is deployed, and `firebase.json` no longer references it —
running `firebase deploy` will not touch these functions.

Every responsibility these functions used to have has been migrated to
**medora-backend** (a plain Next.js app, no Cloud Functions required):

| Old Cloud Function | Now lives in medora-backend |
|---|---|
| `sendInvitationEmail` (`invitationEmail.ts`) | `src/app/api/invitations/send-email/route.ts` |
| `onInvitationWritten`'s relationship-activation write (`relationshipNotifications.ts`) | `src/app/api/invitations/accept/route.ts` |
| `onInvitationWritten`'s push notifications | `src/app/api/notifications/relationship-event/route.ts` |
| `onAccessRevoked` | `src/app/api/notifications/relationship-event/route.ts` (`event: "access-revoked"`) |
| `checkMissedDosesAndAlertCaregivers` (`missedDoseAlerts.ts`) | `src/app/api/cron/missed-dose-check/route.ts` — **requires an external scheduler to actually call it periodically; nothing does this automatically yet.** See that route's doc comment and `.github/workflows/missed-dose-cron.yml`. |

This source is kept only as historical reference (it was real, working,
deployable code) — not deleted, not maintained, not part of any
deployment instructions. Do not deploy it and do not add new
responsibilities here; add them to medora-backend instead.
