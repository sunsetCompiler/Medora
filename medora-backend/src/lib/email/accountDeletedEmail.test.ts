import { describe, it, expect } from "vitest";
import { buildAccountDeletedEmailHtml, buildAccountDeletedEmailText } from "./accountDeletedEmail";

describe("buildAccountDeletedEmailHtml", () => {
  it("greets the person by name when one is given, and falls back gracefully when not", () => {
    expect(buildAccountDeletedEmailHtml("Jane")).toContain("Hi Jane,");
    const withoutName = buildAccountDeletedEmailHtml(null);
    expect(withoutName).toContain("Hi,");
    expect(withoutName).not.toContain("Hi null");
  });

  it("escapes an HTML-unsafe display name", () => {
    const html = buildAccountDeletedEmailHtml(`</p><script>alert(1)</script>`);
    expect(html).not.toContain("<script>alert(1)</script>");
  });

  it("states the deletion is permanent and lists what was removed", () => {
    const html = buildAccountDeletedEmailHtml("Jane");
    expect(html).toMatch(/permanently deleted/i);
    expect(html).toMatch(/prescriptions/i);
  });

  it("tells the recipient to contact support if they didn't request this", () => {
    const html = buildAccountDeletedEmailHtml("Jane");
    expect(html).toMatch(/didn't request this deletion/i);
  });

  it("never contains localhost", () => {
    expect(buildAccountDeletedEmailHtml("Jane")).not.toMatch(/localhost/i);
  });
});

describe("buildAccountDeletedEmailText", () => {
  it("mirrors the HTML version's key messaging and shared footer", () => {
    const text = buildAccountDeletedEmailText("Jane");
    expect(text).toMatch(/permanently deleted/i);
    expect(text).toContain("medora.hello@gmail.com");
  });
});
