// Why a push couldn't be sent, in words safe to show and log (ADR 0009). Never includes a key or a
// push address: only the push service's status, its short reason, or web-push's own message.

const MAX_REASON = 120;

/** A key from the environment, without spaces, line breaks or quotes pasted around it. */
export function cleanKey(value: string | undefined): string | null {
  const cleaned = (value ?? "")
    .trim()
    .replace(/^(["'])([\s\S]*)\1$/, "$2")
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

export type SendFailure = { status: number; reason: string | null };

function short(text: string): string | null {
  const trimmed = text.trim();
  return trimmed.length > 0 ? trimmed.slice(0, MAX_REASON) : null;
}

/**
 * The status and reason from a web-push error. A push service's reply has a status code and
 * often a JSON body with a "reason" (Apple's do). Errors before anything was sent, such as a
 * malformed key, have status 0 and web-push's message.
 */
export function pushErrorDetails(error: unknown): SendFailure {
  if (typeof error === "object" && error !== null && "statusCode" in error) {
    const status = typeof error.statusCode === "number" ? error.statusCode : 0;
    const body =
      "body" in error && typeof error.body === "string" ? error.body : "";
    let reason = short(body);
    try {
      const parsed: unknown = JSON.parse(body);
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        "reason" in parsed &&
        typeof parsed.reason === "string"
      ) {
        reason = short(parsed.reason);
      }
    } catch {
      // Not JSON: keep the text.
    }
    return { status, reason };
  }
  if (error instanceof Error)
    return { status: 0, reason: short(error.message) };
  if (typeof error === "string") return { status: 0, reason: short(error) };
  return { status: 0, reason: null };
}

/** The message shown when a test notification couldn't be sent. */
export function describeSendFailure(failure: SendFailure | null): string {
  const again = "Try again in a minute.";
  if (failure === null) return `Couldn't send the test. ${again}`;
  if (failure.status > 0) {
    const reason = failure.reason ? ` (${failure.reason})` : "";
    return `Couldn't send the test. Apple replied ${failure.status}${reason}. ${again}`;
  }
  return failure.reason
    ? `Couldn't send the test: ${failure.reason}. ${again}`
    : `Couldn't send the test. ${again}`;
}
