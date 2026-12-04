import "server-only";
import webpush from "web-push";
import { SITE_URL } from "../shortcuts/site";
import type { Device, Notification } from "./push";
import { cleanKey, pushErrorDetails, type SendFailure } from "./push-errors";

// Sending web push (ADR 0009). The keys come from the environment: the public key is also built
// into the page for subscribing; the private key never leaves the server. Spaces, line breaks
// and quotes pasted around a key are removed.

function vapidKeys(): { publicKey: string; privateKey: string } | null {
  const publicKey = cleanKey(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  const privateKey = cleanKey(process.env.VAPID_PRIVATE_KEY);
  return publicKey && privateKey ? { publicKey, privateKey } : null;
}

/** Whether both push keys are set on the server. */
export function pushConfigured(): boolean {
  return vapidKeys() !== null;
}

/**
 * Send one notification. Returns the push service's status code, or 0 if nothing reached it.
 * A failure is logged with its status and reason only (never a key or push address), and passed
 * to `onFailure`. Throws only if the push keys aren't set.
 *
 * `topic`: a waiting notification with the same topic is replaced by a newer one, as reminders
 * are. Null keeps every one, as "added" notifications need (each names different items).
 */
export async function sendWebPush(
  device: Device,
  notification: Notification,
  ttlSeconds: number,
  onFailure?: (failure: SendFailure) => void,
  topic: string | null = "running-low",
): Promise<number> {
  const keys = vapidKeys();
  if (!keys) throw new Error("Push keys aren't set");
  try {
    const result = await webpush.sendNotification(
      {
        endpoint: device.endpoint,
        keys: { p256dh: device.p256dh, auth: device.auth },
      },
      JSON.stringify(notification),
      {
        // Apple needs a URL or mailto: here, and refuses localhost. The site's own address names
        // the sender without any personal details.
        vapidDetails: { subject: SITE_URL, ...keys },
        TTL: ttlSeconds,
        urgency: "normal",
        ...(topic ? { topic } : {}),
        timeout: 10_000,
      },
    );
    return result.statusCode;
  } catch (error) {
    const failure = pushErrorDetails(error);
    console.error("Couldn't send a push:", failure);
    onFailure?.(failure);
    return failure.status;
  }
}
