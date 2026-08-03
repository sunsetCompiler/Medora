import { describe, it, expect } from "vitest";
import { buildWaitlistEmailHtml, buildWaitlistEmailText } from "./waitlistEmail";

describe("buildWaitlistEmailHtml", () => {
  const html = buildWaitlistEmailHtml();

  it("links to the production site, never localhost", () => {
    expect(html).toContain('href="https://medoraapp.com"');
    expect(html).not.toMatch(/localhost/i);
  });

  it("makes clear no account was created and this is a one-time confirmation", () => {
    expect(html).toMatch(/on the list/i);
    expect(html).toMatch(/no account was created/i);
  });
});

describe("buildWaitlistEmailText", () => {
  const text = buildWaitlistEmailText();

  it("mirrors the HTML version's link and messaging", () => {
    expect(text).toContain("https://medoraapp.com");
    expect(text).toMatch(/on the list/i);
  });

  it("includes the shared footer", () => {
    expect(text).toContain("medora.hello@gmail.com");
  });
});
