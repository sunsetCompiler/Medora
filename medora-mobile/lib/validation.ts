/**
 * Shared input-validation helpers. Every screen-level validator used by
 * more than one place lives here so the rules stay consistent (a name
 * accepted on Sign Up must be the same name accepted on Profile, the
 * same phone rules everywhere, etc.).
 */

/**
 * A person's display name: must contain at least one letter (Unicode —
 * so accented names like "José" or "Ĥarsha" pass) and may otherwise
 * contain only letters, spaces, hyphens, apostrophes, periods, and
 * parentheses. Anything else (digits-only strings, `5ĥ,&**`, stray
 * punctuation, emoji) is rejected — the rule is deliberately
 * permissive about real-world names while still catching obviously
 * invalid input.
 */
const NAME_ALLOWED = /^[\p{L}\s\-'.()]+$/u;

export function isValidProfileName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  if (!/[\p{L}]/u.test(trimmed)) return false; // at least one letter
  return NAME_ALLOWED.test(trimmed);
}

/**
 * An Indian mobile number for the Emergency Profile: exactly 10 digits
 * after stripping anything that isn't a digit AND a leading Indian
 * country code. `+91 98765 43210`, `91 9876543210`, `98765-43210`, and
 * `9876543210` all normalize to the same 10 digits — without the
 * country-code strip, a perfectly dialable `+91 98765 43210` would
 * come out as 12 digits and fail the 10-digit rule it should pass.
 */
export function normalizePhoneDigits(value: string): string {
  const digits = value.replace(/\D/g, "");
  // `91` followed by a 10-digit mobile number is the Indian country
  // code — strip it so "+91 98765 43210" normalizes to 10 digits.
  // Only ever strips a leading 91 that leaves exactly 10 digits.
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }
  return digits;
}

export function isValidIndianMobile(phone: string): boolean {
  const digits = normalizePhoneDigits(phone);
  return digits.length === 10;
}

/**
 * A manually-entered dosage string (e.g. "1 tablet", "500mg", "half
 * tablet"). Must be non-empty, and if it contains a number, that number
 * must be greater than zero — "0", "0mg" and "0 tablet" are rejected
 * (see the "dosage = 0" bug) while any legitimate quantity passes.
 */
export function isValidDosage(dosage: string): boolean {
  const trimmed = dosage.trim();
  if (!trimmed) return false;

  const numericMatch = trimmed.match(/\d+(?:[.,]\d+)?/);
  if (!numericMatch) return true; // text-only dosages ("as needed") are fine
  const value = Number(numericMatch[0].replace(",", "."));
  return !Number.isNaN(value) && value > 0;
}
