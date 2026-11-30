/**
 * Field masking for staff who may find a customer but not see who they are (AUTH-14): the
 * counter shows enough to confirm the person in front of it, never the full name or phone (`maskPhone()` in `phone.ts`).
 */

const MASK = "***";

/** Keeps the first two letters of each word: `Rahim Uddin` → `Ra*** Ud***`. */
export function maskName(name: string): string {
  const words = name
    .trim()
    .split(/\s+/u)
    .filter((word) => word !== "");
  if (words.length === 0) return MASK;
  return words
    .map((word) => `${[...word].slice(0, word.length > 3 ? 2 : 1).join("")}${MASK}`)
    .join(" ");
}
