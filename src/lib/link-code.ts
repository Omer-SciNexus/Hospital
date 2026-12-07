/**
 * Codes from reception: 10 characters from Crockford's base 32 (no I, L, O or U, so
 * nothing looks alike), shown as two groups of 5. That is 50 bits of chance.
 */
export const LINK_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const LINK_CODE_LENGTH = 10;

/** Turns what a person typed into the stored form, or null if it cannot be a code. */
export function normalizeLinkCode(input: string): string | null {
  const code = input
    .toUpperCase()
    .replace(/[\s-]+/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  if (code.length !== LINK_CODE_LENGTH) return null;
  return [...code].every((c) => LINK_CODE_ALPHABET.includes(c)) ? code : null;
}

/** "ABCDE12345" → "ABCDE-12345", easier to read out and type. */
export function formatLinkCode(code: string) {
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}
