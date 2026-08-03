import { describe, it, expect } from "vitest";
import { evaluateMissedDose, getMissedDoseStatus } from "./missedDose";
import type { MedicationSchedule } from "./types";

describe("evaluateMissedDose", () => {
  it("takes no action within the grace period", () => {
    const result = evaluateMissedDose({ minutesLate: 10, minutesUntilNextDose: null });
    expect(result.action).toBe("none");
  });

  it("suggests skipping when close to the next scheduled dose", () => {
    const result = evaluateMissedDose({ minutesLate: 45, minutesUntilNextDose: 60 });
    expect(result.action).toBe("skip_and_continue");
    expect(result.message).toMatch(/skip/i);
  });

  it("suggests taking it now when the next dose is far away", () => {
    const result = evaluateMissedDose({ minutesLate: 45, minutesUntilNextDose: 300 });
    expect(result.action).toBe("take_now");
  });

  it("suggests taking it now when there is no known next dose", () => {
    const result = evaluateMissedDose({ minutesLate: 45, minutesUntilNextDose: null });
    expect(result.action).toBe("take_now");
  });

  it("treats exactly the grace-period boundary as still overdue", () => {
    const result = evaluateMissedDose({ minutesLate: 30, minutesUntilNextDose: null });
    expect(result.action).not.toBe("none");
  });
});

describe("getMissedDoseStatus", () => {
  function scheduleAt(times: string[], flexible = false): MedicationSchedule {
    return {
      medicationId: "med-1",
      medicineName: "Test Medicine",
      slots: times.map((time) => ({ time, label: "Morning" })),
      source: "default-spread",
      explanation: "",
      flexible,
    };
  }

  it("returns null for a flexible ('as needed') schedule", () => {
    const status = getMissedDoseStatus(scheduleAt([], true), false, new Date());
    expect(status).toBeNull();
  });

  it("returns null once the dose is already marked completed", () => {
    const now = new Date();
    now.setHours(8, 0, 0, 0);
    const status = getMissedDoseStatus(scheduleAt(["06:00"]), true, now);
    expect(status).toBeNull();
  });

  it("returns null when nothing is overdue yet", () => {
    const now = new Date();
    now.setHours(8, 0, 0, 0);
    // Dose is at 9am — still in the future relative to "now".
    const status = getMissedDoseStatus(scheduleAt(["09:00"]), false, now);
    expect(status).toBeNull();
  });

  it("flags an overdue dose past the grace period", () => {
    const now = new Date();
    now.setHours(8, 0, 0, 0);
    // Dose was at 7:00, now it's 8:00 — 60 minutes late, past the 30-minute grace period.
    const status = getMissedDoseStatus(scheduleAt(["07:00"]), false, now);
    expect(status).not.toBeNull();
    expect(status?.minutesLate).toBe(60);
    expect(status?.slotTime).toBe("07:00");
  });
});
