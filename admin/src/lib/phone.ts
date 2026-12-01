/**
 * Shared phone normalization utilities for NetBite Chennai.
 * Handles bare 10-digit Indian numbers (6-9xxxxxxxxx), 0-prefixed,
 * 91-prefixed, and full E.164 international phone strings.
 */

/** Extracts a valid 10-digit Indian mobile number, or null if invalid. */
export function extractIndianTenDigits(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  const normalized =
    digits.length === 12 && digits.startsWith("91")
      ? digits.slice(2)
      : digits.length === 11 && digits.startsWith("0")
        ? digits.slice(1)
        : digits;
  return /^[6-9]\d{9}$/.test(normalized) ? normalized : null;
}

/**
 * Normalizes a phone input into strict E.164 format (e.g. "+919840012345"),
 * defaulting 10-digit Indian numbers to "+91". Returns null if invalid.
 */
export function normalizeIndianPhone(raw: string): string | null {
  const ten = extractIndianTenDigits(raw);
  if (ten) return `+91${ten}`;
  const stripped = raw.trim().replace(/[\s\-()]/g, "");
  return /^\+\d{7,15}$/.test(stripped) ? stripped : null;
}
