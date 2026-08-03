import { describe, it, expect } from "vitest";
import { buildWelcomeEmailHtml, buildWelcomeEmailText } from "./welcomeEmail";

describe("buildWelcomeEmailHtml", () => {
  it("greets the person by name when one is given", () => {
    const html = buildWelcomeEmailHtml("Jane Doe");
    expect(html).toContain("Hi Jane Doe,");
  });

  it("falls back to a name-free greeting when displayName is null", () => {
    const html = buildWelcomeEmailHtml(null);
    expect(html).toContain("Hi,");
    expect(html).not.toContain("Hi null");
    expect(html).not.toContain("Hi undefined");
  });

  it("escapes an HTML-unsafe display name instead of injecting it raw", () => {
    const html = buildWelcomeEmailHtml(`<img src=x onerror=alert(1)>`);
    expect(html).not.toContain("<img src=x onerror=alert(1)>");
    expect(html).toContain("&lt;img");
  });

  it("links to the production account page, never localhost", () => {
    const html = buildWelcomeEmailHtml("Jane");
    expect(html).toContain('href="https://medoraapp.com/account"');
    expect(html).not.toMatch(/localhost/i);
  });
});

describe("buildWelcomeEmailText", () => {
  it("includes the production account link and shared footer", () => {
    const text = buildWelcomeEmailText("Jane");
    expect(text).toContain("https://medoraapp.com/account");
    expect(text).toContain("medora.hello@gmail.com");
  });
});
