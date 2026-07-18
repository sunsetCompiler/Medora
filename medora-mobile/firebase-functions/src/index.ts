/**
 * ⚠️ NOT DEPLOYED — see ../DEPRECATED.md.
 *
 * Medora runs on the free Firebase Spark plan, which cannot deploy
 * Cloud Functions at all (that requires the paid Blaze plan). Every
 * responsibility below has been migrated to medora-backend's API
 * routes instead. This file is kept only as historical reference;
 * `firebase.json` no longer references this directory, so
 * `firebase deploy` will not touch it.
 */

import { initializeApp } from "firebase-admin/app";

initializeApp();

export { checkMissedDosesAndAlertCaregivers } from "./missedDoseAlerts";
export { sendInvitationEmail } from "./invitationEmail";
export { onInvitationWritten, onAccessRevoked } from "./relationshipNotifications";
