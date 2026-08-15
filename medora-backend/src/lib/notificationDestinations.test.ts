import { describe, it, expect } from "vitest";
import {
  destinationForNotificationData,
  RELATIONSHIP_SCREEN_ROUTES,
} from "../../../medora-mobile/lib/notifications/notification-destinations";

/**
 * Regression tests for medora-mobile/lib/notifications/notification-
 * destinations.ts — the pure decision logic behind \"where does a
 * tapped notification take the user?\". The mobile app has no test
 * runner of its own, so these live in the backend's vitest suite and
 * import the (dependency-free) module directly, same as
 * mobileValidation.test.ts.
 */

describe("destinationForNotificationData — relationship-event pushes (data.screen)", () => {
  it("routes every backend-supported screen value to that route", () => {
    for (const route of RELATIONSHIP_SCREEN_ROUTES) {
      expect(destinationForNotificationData({ screen: route })).toEqual({ kind: "screen", route });
    }
  });

  it("accepts a bare screen name without a leading slash", () => {
    expect(destinationForNotificationData({ screen: "family" })).toEqual({
      kind: "screen",
      route: "/family",
    });
    expect(destinationForNotificationData({ screen: "caregiver-dashboard" })).toEqual({
      kind: "screen",
      route: "/caregiver-dashboard",
    });
  });

  it("never invents routes — an unknown screen falls through to the payload checks", () => {
    expect(destinationForNotificationData({ screen: "/notifications" })).toEqual({ kind: "home" });
    expect(destinationForNotificationData({ screen: "/admin" })).toEqual({ kind: "home" });
  });

  it("prefers screen over other payload fields when both are present", () => {
    expect(
      destinationForNotificationData({ screen: "caregiver-dashboard", medicineId: "m1" })
    ).toEqual({ kind: "screen", route: "/caregiver-dashboard" });
  });
});

describe("destinationForNotificationData — legacy reminder payloads", () => {
  it("opens a single-medicine reminder's medicine", () => {
    expect(destinationForNotificationData({ medicineId: "med-123" })).toEqual({
      kind: "medicine",
      id: "med-123",
    });
  });

  it("keeps grouped (multi-medicine) reminders on the Reminders screen", () => {
    expect(destinationForNotificationData({ medicineIds: ["a", "b"] })).toEqual({
      kind: "grouped-medicines",
    });
  });

  it("opens an online-appointment reminder's meeting link", () => {
    expect(destinationForNotificationData({ appointmentId: "appt-1", meetingLink: "https://meet.example/x" })).toEqual({
      kind: "meeting-link",
      url: "https://meet.example/x",
    });
  });
});

describe("destinationForNotificationData — unknown payloads", () => {
  it("goes to the neutral home instead of an arbitrary screen", () => {
    expect(destinationForNotificationData({ appointmentId: "in-person-appt" })).toEqual({
      kind: "home",
    });
    expect(destinationForNotificationData({ foo: "bar" })).toEqual({ kind: "home" });
    expect(destinationForNotificationData(undefined)).toEqual({ kind: "home" });
    expect(destinationForNotificationData({})).toEqual({ kind: "home" });
  });

  it("ignores malformed field types", () => {
    expect(destinationForNotificationData({ medicineId: 42 })).toEqual({ kind: "home" });
    expect(destinationForNotificationData({ medicineIds: "not-an-array" })).toEqual({ kind: "home" });
    expect(destinationForNotificationData({ medicineIds: [] })).toEqual({ kind: "home" });
    expect(destinationForNotificationData({ meetingLink: 42 })).toEqual({ kind: "home" });
    expect(destinationForNotificationData({ screen: 42 })).toEqual({ kind: "home" });
  });
});
