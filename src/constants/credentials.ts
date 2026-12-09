/**
 * Zod-free constants of `schemas/credentials.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/credentials.ts` re-exports them.
 */
export const STAFF_PASSWORD_MIN_LENGTH = 10;

/** argon2 accepts longer input, but nobody types this much; it also caps hashing cost. */
export const PASSWORD_MAX_LENGTH = 128;

/** Small list of common passwords long enough to pass the length rule (compared case-insensitively). */
const COMMON_PASSWORDS = new Set([
  "0123456789",
  "1234567890",
  "0987654321",
  "9876543210",
  "1111111111",
  "1234512345",
  "1234567891",
  "12345678910",
  "123456789a",
  "a123456789",
  "1q2w3e4r5t",
  "1qaz2wsx3edc",
  "qwertyuiop",
  "qwerty1234",
  "qwerty12345",
  "qwerty123456",
  "asdfghjkl1",
  "asdfghjkl;",
  "zxcvbnm123",
  "abcdefghij",
  "abc1234567",
  "abcd123456",
  "password12",
  "password123",
  "password1234",
  "password@123",
  "passw0rd123",
  "p@ssw0rd123",
  "iloveyou12",
  "iloveyou123",
  "welcome123",
  "welcome@123",
  "letmein123",
  "changeme12",
  "changeme123",
  "admin12345",
  "admin@1234",
  "admin@12345",
  "administrator",
  "superadmin",
  "superadmin1",
  "supershop1",
  "supershop123",
  "bangladesh",
  "bangladesh1",
  "bangladesh123",
  "dhaka12345",
  "dhaka123456",
  "allahuakbar",
  "alhamdulillah",
  "bismillah123",
  "football123",
  "cricket123",
  "computer123",
  "internet123",
  "sunshine123",
  "monkey12345",
  "dragon12345",
  "princess123",
  "trustno1234",
]);

function isRepeatedCharacter(value: string): boolean {
  return value.length > 0 && [...value].every((character) => character === value[0]);
}

export function isCommonPassword(password: string): boolean {
  return COMMON_PASSWORDS.has(password.toLowerCase()) || isRepeatedCharacter(password);
}

function isStraightSequence(digits: string): boolean {
  const steps = new Set<number>();
  for (let index = 1; index < digits.length; index += 1) {
    steps.add(Number(digits[index]) - Number(digits[index - 1]));
  }
  return steps.size === 1 && (steps.has(1) || steps.has(-1));
}

export function isWeakPin(pin: string): boolean {
  return isRepeatedCharacter(pin) || isStraightSequence(pin);
}
