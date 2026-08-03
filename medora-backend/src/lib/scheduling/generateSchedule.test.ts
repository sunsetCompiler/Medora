import { describe, it, expect } from "vitest";
import { generateSchedule, type SchedulableMedication } from "./generateSchedule";

function med(overrides: Partial<SchedulableMedication>): SchedulableMedication {
  return { id: "1", name: "Test Med", generic: [], frequency: "once daily", ...overrides };
}

describe("generateSchedule", () => {
  it("marks an 'as needed' medicine as flexible with no fixed slots", () => {
    const { schedule } = generateSchedule([med({ frequency: "as needed" })]);
    expect(schedule[0].flexible).toBe(true);
    expect(schedule[0].slots).toEqual([]);
  });

  it("schedules a bedtime instruction at night regardless of frequency wording", () => {
    const { schedule } = generateSchedule([
      med({ frequency: "once daily", instructions: "take at bedtime" }),
    ]);
    expect(schedule[0].slots).toHaveLength(1);
    expect(schedule[0].slots[0].time).toBe("22:00");
    expect(schedule[0].slots[0].label).toBe("Night");
  });

  it("schedules twice-daily medicine into two slots", () => {
    const { schedule } = generateSchedule([med({ frequency: "twice daily" })]);
    expect(schedule[0].slots).toHaveLength(2);
  });

  it("parses '1-0-1' style frequency as two doses a day", () => {
    const { schedule } = generateSchedule([med({ frequency: "1-0-1" })]);
    expect(schedule[0].slots).toHaveLength(2);
  });

  it("parses '1-1-1' style frequency as three doses a day", () => {
    const { schedule } = generateSchedule([med({ frequency: "1-1-1" })]);
    expect(schedule[0].slots).toHaveLength(3);
  });

  it("schedules before-food instructions ahead of meal times", () => {
    const { schedule } = generateSchedule([
      med({ frequency: "once daily", instructions: "take before breakfast" }),
    ]);
    // Breakfast is modeled at 08:00, before-food offset is -30 minutes.
    expect(schedule[0].slots[0].time).toBe("07:30");
  });

  it("applies a known ingredient timing preference when no explicit instruction is given", () => {
    const { schedule } = generateSchedule([
      med({ name: "Pantocid", generic: ["pantoprazole"], frequency: "once daily" }),
    ]);
    expect(schedule[0].source).toBe("ingredient-preference");
    expect(schedule[0].explanation).toMatch(/empty stomach/i);
  });

  it("flags levothyroxine + calcium both pinned to the same prescribed time as monitoring-required, without silently moving either", () => {
    // Both medicines have an EXPLICIT prescription instruction, so
    // both are "pinned" — generateSchedule deliberately never
    // auto-moves a prescriber-specified time; it only does that for a
    // medicine with no explicit timing of its own (see the next test).
    const { schedule, interactions } = generateSchedule([
      med({ id: "1", name: "Thyronorm", generic: ["levothyroxine"], frequency: "once daily", instructions: "before breakfast" }),
      med({ id: "2", name: "Calcium Sandoz", generic: ["calcium"], frequency: "once daily", instructions: "before breakfast" }),
    ]);

    expect(interactions).toHaveLength(1);
    expect(interactions[0].medicineNames).toEqual(["Thyronorm", "Calcium Sandoz"]);
    expect(interactions[0].classification).toBe("monitoring-required");

    const [thyronorm, calcium] = schedule;
    expect(thyronorm.slots[0].time).toBe(calcium.slots[0].time);
  });

  it("auto-separates levothyroxine from calcium when only one has an explicit prescribed time", () => {
    const { schedule, interactions } = generateSchedule([
      med({ id: "1", name: "Thyronorm", generic: ["levothyroxine"], frequency: "once daily", instructions: "before breakfast" }),
      // No explicit instruction — free to be moved.
      med({ id: "2", name: "Calcium Sandoz", generic: ["calcium"], frequency: "once daily" }),
    ]);

    expect(interactions).toHaveLength(1);
    expect(interactions[0].classification).toBe("timing-resolvable");

    const [thyronorm, calcium] = schedule;
    expect(thyronorm.slots[0].time).not.toBe(calcium.slots[0].time);
  });

  it("does not flag two unrelated medicines even if both are pinned at the same time", () => {
    const { interactions } = generateSchedule([
      med({ id: "1", name: "Crocin", generic: ["paracetamol"], frequency: "once daily", instructions: "before breakfast" }),
      med({ id: "2", name: "Vitamin D", generic: ["cholecalciferol"], frequency: "once daily", instructions: "before breakfast" }),
    ]);
    expect(interactions).toEqual([]);
  });

  it("flags duplicate ingredients across two differently-named medicines", () => {
    const { interactions } = generateSchedule([
      med({ id: "1", name: "Crocin", generic: ["paracetamol"] }),
      med({ id: "2", name: "Dolo 650", generic: ["paracetamol"] }),
    ]);
    const duplicateFinding = interactions.find((i) => i.medicineNames.includes("Crocin") && i.medicineNames.includes("Dolo 650"));
    expect(duplicateFinding).toBeDefined();
    expect(duplicateFinding?.classification).toBe("monitoring-required");
  });

  it("returns slots sorted chronologically regardless of input order", () => {
    const { schedule } = generateSchedule([med({ frequency: "three times daily" })]);
    const times = schedule[0].slots.map((s) => s.time);
    const sorted = [...times].sort();
    expect(times).toEqual(sorted);
  });
});
