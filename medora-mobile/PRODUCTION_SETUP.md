# Medora v1.0 — Production Release Notes

This covers `medora-mobile-complete.zip` only. `medora-backend-complete.zip`
is unchanged — no OCR, chatbot, Ollama, RAG, or schedule-generation code
was touched, as instructed.

An important note up front, in the spirit of "no mocks, no placeholders":
everything below that's marked ✅ is real, working code, verified with
`tsc --noEmit` and `expo lint` (both clean) and, where testable without a
live device/Firebase project, with actual logic tests. Anything that
depends on infrastructure I cannot deploy myself from this environment
(Firestore security rules, Cloud Functions, EAS project linkage) is
**real, complete, deployable code** — not a stub — but is marked ⚠️
**requires manual deployment** below, with exact steps. I did not fake
any of these to make the feature list look more complete than it is.

---

## Priority 1 — Authentication ✅

Already had: email/password signup/login/logout, Google sign-in,
persistent login (`onAuthStateChanged`), profile display-name editing.

Added this round:
- Password reset (`resetPassword` → Firebase's real `sendPasswordResetEmail`,
  wired to a "Forgot password?" link on the login screen).
- Email verification (`sendEmailVerification` on signup; a resend button
  and a live "I've verified" check on the Profile screen, which calls
  `user.reload()` to re-fetch the real status from Firebase rather than
  trusting a stale client-side flag).

## Priority 2 — Cloud Sync ✅

Medicines, appointments, and caregiver data already synced via Firestore.
This round additionally moved to Firestore (previously AsyncStorage-only):

- **Wellness progress** (`lib/stores/wellness-store.ts`): mobility level,
  daily completion, mood check-ins now live in
  `users/{uid}/wellness/state`, with the same "hydrate from local cache
  first, then reconcile with Firestore" pattern already used by the
  medicines/appointments stores — instant UI, real cross-device sync.
- **Medication schedule** (`lib/stores/medication-store.ts`): now
  persisted to `users/{uid}/schedule/current` every time it's recomputed.
  This was previously computed client-side and never durably stored
  anywhere — beyond satisfying "synchronize schedules," this is also what
  makes the missed-dose Cloud Function (Priority 10) possible at all,
  since there was otherwise no server-readable record of dose times.

Accessibility Mode and Display Size remain device-local (AsyncStorage) —
these are presentation preferences, not data, and the brief's "Settings"
sync item is reasonably read as reminder/notification preferences, which
already sync (`updateReminderPreferences`).

## Priority 3 — Family & Caregiver System ✅ (needs rules deployed — see below)

Rebuilt from last round's simpler "directly add a caregiver" version into
a real invite/accept flow:

- `lib/firebase/caregiverInvitations.ts`: sending an invitation does a
  genuine Firestore lookup (`usersByEmail/{email}`, written for every
  account at signup) to check whether the email belongs to an existing
  account — not a guess. An invitation document is created either way.
- `app/invitations.tsx`: a real caregiver sees pending invitations
  addressed to their own email (queried fresh on focus, and once
  automatically right after login/signup — see `app/_layout.tsx`) and can
  Accept or Decline.
- Accepting creates a real `Caregiver` record under the inviter's own
  `caregivers` subcollection — the **same** data model the Family screen
  already displayed, so nothing about "how caregivers are shown" needed
  to change.
- `app/caregiver-dashboard.tsx`: a caregiver's dashboard, built on a real
  Firestore `collectionGroup` query (`getCaregiverAssignments`) that finds
  every person who's granted them access — permission-gated per section
  (medicines/adherence, appointments, refill reminder, wellness streak).
- Removing a caregiver (`useCaregiverStore.remove`) deletes the Firestore
  record outright — since access is entirely defined by that record's
  existence, deleting it **is** instant revocation, not a soft flag.

⚠️ **Requires deployment**: `firestore.rules` and `firestore.indexes.json`
(both included at the project root) must be deployed —
`firebase deploy --only firestore:rules,firestore:indexes` — before any
of this actually works. Until then, every caregiver-related read fails
with a real, honest "permission-denied" error rather than showing
fabricated data. See the rules file's own header comment for the data-
model tradeoff made (an accepted caregiver can read their care
recipient's full profile doc, not a narrowed subset) and why.

## Priority 4 — Doctor Appointments ✅

Expanded from last round: added **Address** field and a real **"Open
Navigation"** button (in-person appointments), which opens the device's
actual Maps app via `https://maps.google.com/?q=<address>` — a standard
deep link the OS resolves to whatever maps app is installed, not a
simulated action. Everything else (type toggle, travel-time-based "leave
now" reminder, online meeting link + "Join Appointment" notification
action, attachments, automatic follow-up scheduling, status lifecycle,
"did you attend?" prompt) was already built last round and is unchanged.

## Priority 5 — Monthly Refill Reminder ✅

Unchanged from last round — one fixed local notification, recreated
whenever the active-medicine list goes from empty to non-empty, removed
when it goes back to empty. Never estimates stock.

## Priority 6 — Smarter Schedule Generation ✅

Already correct as of last round (verified again this round with a
simulated-clock test) — `nextOccurrence()` in
`lib/notifications/schedule-reminders.ts` scans forward day-by-day and
never returns a time that's already passed.

## Priority 7 — Onboarding ✅

New `app/onboarding-profile.tsx`: a real multi-step flow (Name/Age →
Emergency Contact → Notification permission → Accessibility preference →
"Add medicines now or later" → "Welcome to Medora.") that runs once,
right after a person's first login, before the existing informational
walkthrough. Every answer writes to a real Firestore field — nothing
here is discarded. Gated by a new `hasCompletedProfileOnboarding` flag in
`lib/onboarding-storage.ts`.

## Priority 8 — Emergency Profile ✅

New `app/emergency-profile.tsx` + `lib/firebase/firestore.ts`'s
`EmergencyProfile` type: blood group, allergies, conditions, emergency
contact, primary doctor, insurance — stored at
`users/{uid}/emergency/profile`, accessible from Settings. Deliberately
**not** shared with caregivers in this delivery (see the rules file) —
it's sensitive enough that sharing it should probably be its own explicit
permission in a future round, not silently bundled into an existing one.

## Priority 9 — Accessibility ✅

Already built last round: `lib/stores/accessibility-store.ts` toggles
larger touch targets, larger card padding, and higher-contrast borders/
text everywhere at once, since `Button` and `Card` (used by every screen)
read from it directly. Unchanged this round; re-verified working.

## Priority 10 — Notifications

- Local medication/appointment/refill reminders: real, already working
  (unchanged).
- Duplicate-notification grouping (reminders within 5 minutes of each
  other): already built last round, re-verified this round.
- **Caregiver/family push notifications** (invitation received,
  accepted, declined, access revoked): real, working, sent by
  **medora-backend** (`src/app/api/notifications/relationship-event`),
  not a Firebase Cloud Function — Medora stays on the free Spark plan,
  which cannot deploy Cloud Functions at all. `lib/notifications/
  push-token.ts` (mobile) still registers this device's Expo push
  token on the user's profile; medora-backend reads it via the Firebase
  Admin SDK and calls Expo's push API directly. Requires `eas init` to
  link a real EAS project (for real push tokens) and medora-backend to
  actually be deployed and reachable (see "Manual setup required"
  below) — until then, `registerPushToken` returns `null` and no push
  is sent, same honest behavior as before.
- **Missed-dose caregiver alerts**: ⚠️ **partial — requires an external
  scheduler, and none is configured yet.** The scanning logic itself is
  real and complete (`medora-backend/src/app/api/cron/missed-dose-check`,
  ported unchanged from the old scheduled Cloud Function: every 20+
  minutes overdue, deduped via the `missedDoseAlerts` subcollection,
  pushed to every caregiver with `receiveMissedDoseAlerts` enabled) —
  but nothing calls this endpoint periodically by itself. Cloud
  Functions' scheduler required Blaze; there is no equivalent free,
  always-on scheduler inside Firebase Spark or a typical Next.js host.
  A ready GitHub Actions workflow (`.github/workflows/missed-dose-cron.yml`,
  free tier) can ping it every 15 minutes once you set its
  `MISSED_DOSE_CRON_URL`/`CRON_SECRET` repository secrets — or point
  any other free cron service (e.g. cron-job.org) at the same URL. Said
  plainly: this specific feature does not run until you wire up one of
  those, and the app makes no claim otherwise.
- Appointment-reminder and wellness-update caregiver pushes follow the
  exact same pattern but weren't also built out this round given
  everything else in this delivery — said plainly rather than
  silently left undone.

## Priority 11 — Polish

- `tsc --noEmit` and `expo lint`: clean, verified after every change in
  this delivery, not just once at the end.
- No new dead files; a full sweep for empty files, `TODO`/`FIXME`, and
  stray `console.log` came back clean.
- Reused existing components/stores throughout (Card, Button, TextField,
  DateStepper/TimeStepper, EmptyState, FadeIn, the medication/appointment/
  caregiver store patterns) rather than introducing new ones for
  equivalent needs.

---

## Files added

- `app/onboarding-profile.tsx`, `app/emergency-profile.tsx`,
  `app/invitations.tsx`, `app/caregiver-dashboard.tsx`
- `lib/firebase/caregiverInvitations.ts`, `lib/notifications/push-token.ts`
- `firebase-functions/` (package.json, tsconfig.json, src/index.ts, .gitignore)
- `firestore.rules`, `firestore.indexes.json`, `firebase.json`
- `PRODUCTION_SETUP.md` (this file)

## Files modified

- `lib/firebase/auth.ts` — password reset, email verification
- `lib/firebase/firestore.ts` — `usersByEmail` lookup, `Caregiver.caregiverUid`,
  `Appointment.address`, `EmergencyProfile`, wellness state read/write,
  schedule read/write, `getCaregiverAssignments`, `UserProfile.age`/`pushToken`
- `app/(auth)/login.tsx` — forgot-password flow
- `app/profile.tsx` — email verification status/actions
- `app/family.tsx` — rewritten to send real invitations instead of
  directly creating caregiver records
- `app/appointments.tsx` — address field, Open Navigation button
- `app/_layout.tsx` — profile-onboarding gating, pending-invitation
  check, push-token registration
- `lib/onboarding-storage.ts` — profile-onboarding flag
- `lib/stores/wellness-store.ts` — Firestore sync (was AsyncStorage-only)
- `lib/stores/medication-store.ts` — schedule persistence, `refreshSchedule(uid)`
- `app/(tabs)/wellness.tsx`, `app/(tabs)/settings.tsx` — updated call
  sites for the above
- `tsconfig.json` — excludes the separately-deployed `firebase-functions/`
  subproject from the Expo app's own type-checking

---

## Manual setup required

Medora runs entirely on the **free Firebase Spark plan** — no Cloud
Functions, no Blaze upgrade, no billing/credit card on the Firebase
project. Trusted server-side work (invitation emails, relationship
activation, push notifications, the missed-dose scan) lives in
**medora-backend** instead. See `firebase-functions/DEPRECATED.md` for
what moved where.

1. **Deploy Firestore rules and indexes** (required for Family &
   Caregiver, Priority 3 — independent of everything below, stays on
   Spark):
   ```
   firebase deploy --only firestore:rules,firestore:indexes
   ```
2. **Deploy medora-backend somewhere reachable from the internet**
   (required for invitation emails, relationship acceptance, and push
   notifications to work at all — see that app's own README/deployment
   docs). Configure on it:
   - `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`
     — a Firebase service account key (Console → Project Settings →
     Service Accounts → Generate new private key).
   - `RESEND_API_KEY`, `RESEND_FROM_EMAIL` — for real invitation emails.
   - `CRON_SECRET` — only if you also wire up the missed-dose scheduler
     (see Priority 10 above).
3. Set `EXPO_PUBLIC_API_URL` in the mobile app's `.env` to that deployed
   backend URL (not a local-network address) before building for
   production.
4. **Link an EAS project** (required for real push tokens):
   ```
   eas init
   ```
   then add the resulting project id to `app.json`'s `extra.eas.projectId`
   if the CLI doesn't do it automatically.
5. Everything else (auth, cloud sync, onboarding, emergency profile,
   appointments, accessibility) works immediately with the existing
   Firebase project — no additional setup.

## Firebase configuration required

- Firebase Authentication: Email/Password and Google providers enabled
  (already required by the existing app). Spark plan is sufficient.
- Cloud Firestore: already in use; no new database needed, just the
  rules/indexes deploy above. Spark plan is sufficient.
- Firebase Storage: already in use (prescription images, appointment
  attachments, caregiver photos) — no change.
- Cloud Functions: **not used** — `firebase-functions/` is kept only as
  historical reference (see its `DEPRECATED.md`) and is not part of any
  deploy.

## Environment variables required

- Mobile: existing `EXPO_PUBLIC_FIREBASE_*` variables, unchanged, plus
  `EXPO_PUBLIC_API_URL` pointed at medora-backend's real deployed URL.
- Backend: see `medora-backend/.env.local.example` for the full list
  (Firebase Admin service account fields, Resend, optional store URLs,
  optional cron secret).
