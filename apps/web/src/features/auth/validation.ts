// Input checks for sign-in. Plain functions, so they run the same in the browser (instant
// feedback) and in server actions (the check that counts).

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 254;

/** Must match `otp_length` in supabase/config.toml (and the hosted project's setting). */
export const CODE_LENGTH = 6;

/** A trimmed, lowercased email address, or null if it can't be one. */
export function normalizeEmail(input: string): string | null {
  const email = input.trim().toLowerCase();
  if (email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) {
    return null;
  }
  return email;
}

/** The sign-in code as digits only, or null if it isn't exactly CODE_LENGTH digits. */
export function normalizeCode(input: string): string | null {
  const code = input.replace(/[\s-]/g, "");
  return new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code) ? code : null;
}

/**
 * Where to go after signing in. Only paths inside this app: anything else (another site,
 * a protocol-relative URL, a script URL) or the sign-in page itself becomes "/".
 */
export function safeRedirectPath(next: string | null | undefined): string {
  if (
    !next ||
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.startsWith("/\\")
  ) {
    return "/";
  }
  if (
    next === "/sign-in" ||
    next.startsWith("/sign-in?") ||
    next.startsWith("/sign-in/")
  ) {
    return "/";
  }
  return next;
}
