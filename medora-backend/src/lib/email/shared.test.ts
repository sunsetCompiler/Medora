import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { escapeHtml, sanitizeLine, renderEmailLayout, plainTextFooter, sendEmailViaResend, resolveFromAddress } from "./shared";

describe("escapeHtml", () => {
  it("escapes all five HTML-special characters", () => {
    expect(escapeHtml(`<script>alert("x")</script>&'`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&amp;&#39;"
    );
  });

  it("leaves plain text untouched", () => {
    expect(escapeHtml("Jane Doe")).toBe("Jane Doe");
  });
});

describe("sanitizeLine", () => {
  it("collapses newlines so a subject/greeting can't be multi-line", () => {
    expect(sanitizeLine("Hello\r\nBcc: evil@example.com")).toBe("Hello Bcc: evil@example.com");
  });

  it("trims surrounding whitespace", () => {
    expect(sanitizeLine("  hi  ")).toBe("hi");
  });
});

describe("renderEmailLayout", () => {
  const html = renderEmailLayout({
    title: "Test email",
    previewText: "Preview text",
    bodyHtml: "<p>body</p>",
  });

  it("never contains localhost or a non-production domain", () => {
    expect(html).not.toMatch(/localhost/i);
    expect(html).not.toMatch(/netlify\.app/i);
    expect(html).not.toMatch(/127\.0\.0\.1/);
  });

  it("links to the production privacy, terms, and delete-account pages", () => {
    expect(html).toContain('href="https://medoraapp.com/privacy"');
    expect(html).toContain('href="https://medoraapp.com/terms"');
    expect(html).toContain('href="https://medoraapp.com/delete-account"');
  });

  it("includes a copyright line and the support email as a mailto link", () => {
    expect(html).toMatch(/&copy;\s*\d{4}\s*Medora/);
    expect(html).toContain('href="mailto:medora.hello@gmail.com"');
  });

  it("includes the Medora wordmark and forces light color-scheme", () => {
    expect(html).toContain("MEDORA");
    expect(html).toContain('name="color-scheme" content="light"');
  });

  it("includes a hidden preheader with the given preview text", () => {
    expect(html).toContain("Preview text");
  });

  it("includes a mobile breakpoint for the container and card", () => {
    expect(html).toMatch(/@media only screen and \(max-width: 480px\)/);
  });

  it("escapes the title used in <title>", () => {
    const withSpecialChars = renderEmailLayout({ title: `<b>"hi"</b>`, previewText: "x", bodyHtml: "<p>x</p>" });
    expect(withSpecialChars).toContain("&lt;b&gt;&quot;hi&quot;&lt;/b&gt;");
    expect(withSpecialChars).not.toContain("<title><b>");
  });
});

describe("plainTextFooter", () => {
  const footer = plainTextFooter();

  it("mirrors the HTML footer's links and never contains localhost", () => {
    expect(footer).toContain("https://medoraapp.com/privacy");
    expect(footer).toContain("https://medoraapp.com/terms");
    expect(footer).toContain("https://medoraapp.com/delete-account");
    expect(footer).not.toMatch(/localhost/i);
  });

  it("includes the support email and a copyright line", () => {
    expect(footer).toContain("medora.hello@gmail.com");
    expect(footer).toMatch(/©\s*\d{4}\s*Medora/);
  });
});

describe("resolveFromAddress", () => {
  const originalEnv = process.env.RESEND_FROM_EMAIL;
  afterEach(() => {
    if (originalEnv === undefined) delete process.env.RESEND_FROM_EMAIL;
    else process.env.RESEND_FROM_EMAIL = originalEnv;
  });

  it("falls back to the shared test sender and flags it as such when unset", () => {
    delete process.env.RESEND_FROM_EMAIL;
    const result = resolveFromAddress();
    expect(result.isTestSender).toBe(true);
    expect(result.address).toBe("Medora <onboarding@resend.dev>");
  });

  it("wraps a bare configured address with the Medora display name", () => {
    process.env.RESEND_FROM_EMAIL = "hello@medoraapp.com";
    const result = resolveFromAddress();
    expect(result.isTestSender).toBe(false);
    expect(result.address).toBe("Medora <hello@medoraapp.com>");
  });

  it("leaves an already-formatted 'Name <addr>' configured address untouched", () => {
    process.env.RESEND_FROM_EMAIL = "Medora Team <team@medoraapp.com>";
    const result = resolveFromAddress();
    expect(result.address).toBe("Medora Team <team@medoraapp.com>");
  });
});

describe("sendEmailViaResend", () => {
  const originalApiKey = process.env.RESEND_API_KEY;
  const originalFrom = process.env.RESEND_FROM_EMAIL;

  beforeEach(() => {
    process.env.RESEND_API_KEY = "test-key";
    process.env.RESEND_FROM_EMAIL = "hello@medoraapp.com";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalApiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = originalApiKey;
    if (originalFrom === undefined) delete process.env.RESEND_FROM_EMAIL;
    else process.env.RESEND_FROM_EMAIL = originalFrom;
  });

  it("reports failure without calling fetch when RESEND_API_KEY is missing", async () => {
    delete process.env.RESEND_API_KEY;
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const result = await sendEmailViaResend({ to: "a@example.com", subject: "s", html: "<p/>", text: "t", logContext: "test" });

    expect(result.sent).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("succeeds on the first attempt when Resend returns 2xx", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);

    const result = await sendEmailViaResend({ to: "a@example.com", subject: "s", html: "<p/>", text: "t", logContext: "test" });

    expect(result.sent).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("retries once after a failed first attempt, then succeeds", async () => {
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(new Response("server error", { status: 500 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);

    const result = await sendEmailViaResend({ to: "a@example.com", subject: "s", html: "<p/>", text: "t", logContext: "test" });

    expect(result.sent).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  }, 10_000);

  it("reports failure after exhausting both attempts", async () => {
    const fetchSpy = vi.fn().mockRejectedValue(new Error("network down"));
    vi.stubGlobal("fetch", fetchSpy);

    const result = await sendEmailViaResend({ to: "a@example.com", subject: "s", html: "<p/>", text: "t", logContext: "test" });

    expect(result.sent).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  }, 10_000);

  it("sends exactly one email to exactly the intended recipient (no accidental cc/bcc, no duplicate sends on success)", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);

    await sendEmailViaResend({ to: "person@example.com", subject: "s", html: "<p/>", text: "t", logContext: "test" });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchSpy.mock.calls[0][1].body);
    expect(body.to).toEqual(["person@example.com"]);
  });
});
