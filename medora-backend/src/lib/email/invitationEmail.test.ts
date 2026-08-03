import { describe, it, expect } from "vitest";
import { buildInvitationEmailHtml, buildInvitationEmailText, formatExpiry, sanitizeLine } from "./invitationEmail";

const baseContent = {
  patientName: "Jane Doe",
  recipientName: "John Smith",
  relationshipType: "family",
  relationshipLabel: "Spouse",
  inviteLink: "medoramobile://invite/abc123?role=family&name=Jane",
  expiryText: null,
};

describe("buildInvitationEmailHtml (post shared-layout refactor)", () => {
  it("still renders the invite link, patient name, and Accept Invitation CTA", () => {
    const html = buildInvitationEmailHtml(baseContent);
    expect(html).toContain(baseContent.inviteLink);
    expect(html).toContain("Jane Doe");
    expect(html).toContain("Accept Invitation");
  });

  it("escapes patient and recipient names", () => {
    const html = buildInvitationEmailHtml({
      ...baseContent,
      patientName: `<b>Jane</b>`,
      recipientName: `"John"`,
    });
    expect(html).not.toContain("<b>Jane</b>");
    expect(html).toContain("&lt;b&gt;Jane&lt;/b&gt;");
  });

  it("shows the expiry note only when expiryText is provided", () => {
    const withExpiry = buildInvitationEmailHtml({ ...baseContent, expiryText: "January 1, 2027" });
    expect(withExpiry).toMatch(/expires on January 1, 2027/);

    const withoutExpiry = buildInvitationEmailHtml(baseContent);
    expect(withoutExpiry).not.toMatch(/expires on/);
  });

  it("still uses the shared branded layout (logo wordmark, footer links, no localhost)", () => {
    const html = buildInvitationEmailHtml(baseContent);
    expect(html).toContain("MEDORA");
    expect(html).toContain('href="https://medoraapp.com/privacy"');
    expect(html).not.toMatch(/localhost/i);
  });
});

describe("buildInvitationEmailText", () => {
  it("includes the invite link and the shared footer", () => {
    const text = buildInvitationEmailText(baseContent);
    expect(text).toContain(baseContent.inviteLink);
    expect(text).toContain("medora.hello@gmail.com");
  });
});

describe("formatExpiry", () => {
  it("formats a Date as a long-form date string", () => {
    expect(formatExpiry(new Date("2027-01-15T00:00:00Z"))).toMatch(/January 1[45], 2027/);
  });

  it("returns null for null/undefined input", () => {
    expect(formatExpiry(null)).toBeNull();
    expect(formatExpiry(undefined)).toBeNull();
  });
});

describe("sanitizeLine (re-exported from ./shared)", () => {
  it("strips newlines", () => {
    expect(sanitizeLine("a\nb")).toBe("a b");
  });
});
