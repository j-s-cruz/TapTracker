"use client";

import Link from "next/link";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  addedOnHere,
  base64UrlToBytes,
  deviceOwnership,
  reminderCardState,
  type CardState,
  type StoredOwner,
} from "./push";
import {
  removeReminderDevice,
  saveReminderDevice,
  sendTestReminder,
  setAddedNotifications,
} from "./push-actions";
import type { ReminderCardData } from "./push-queries";

/** Who turned reminders on for this device, kept on the device itself. */
const OWNER_KEY = "taptracker:reminder-owner";

type Device = {
  supported: boolean;
  standalone: boolean;
  permission: NotificationPermission;
  onHere: boolean;
  /** This person's subscription for this device, when reminders are on here. */
  subscriptionId: string | null;
};

function readOwner(): StoredOwner | null {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(OWNER_KEY) ?? "null",
    );
    return typeof value === "object" &&
      value !== null &&
      "userId" in value &&
      "subscriptionId" in value &&
      typeof value.userId === "string" &&
      typeof value.subscriptionId === "string"
      ? { userId: value.userId, subscriptionId: value.subscriptionId }
      : null;
  } catch {
    return null;
  }
}

function isStandalone(): boolean {
  const iosStandalone =
    "standalone" in navigator && navigator.standalone === true;
  return iosStandalone || matchMedia("(display-mode: standalone)").matches;
}

/**
 * The Running low page's reminder card (ADR 0009). Turns web push on or off for this device and
 * sends a test. Give it a `key` of the user's id: a device is never handed from one person to
 * another, and nothing shown here carries over to them.
 */
export function ReminderCard({
  userId,
  data,
}: {
  userId: string;
  data: ReminderCardData;
}) {
  const [device, setDevice] = useState<Device | null>(null);
  const [message, setMessage] = useState<{
    text: string;
    tone: "info" | "error";
  } | null>(null);
  const [pending, startTransition] = useTransition();
  // "Added" switched here but not yet saved; null shows the saved setting from `data`.
  const [addedChange, setAddedChange] = useState<boolean | null>(null);
  const registration = useRef<ServiceWorkerRegistration | null>(null);

  // Next.js hides this page when you leave it, keeping its state (Cache Components). Forget any
  // message, and ignore results that arrive after leaving.
  const visit = useRef(0);
  useLayoutEffect(
    () => () => {
      visit.current += 1;
      setMessage(null);
      setAddedChange(null);
    },
    [],
  );

  const mySubscriptionIds = data.mySubscriptionIds.join(",");
  const configured = data.configured;
  useEffect(() => {
    let cancelled = false;
    async function check() {
      const supported =
        "serviceWorker" in navigator &&
        "PushManager" in window &&
        "Notification" in window;
      // Without push set up on the server there's nothing to check, so don't install anything.
      if (!supported || !configured) {
        if (!cancelled) {
          setDevice({
            supported,
            standalone: isStandalone(),
            permission: "default",
            onHere: false,
            subscriptionId: null,
          });
        }
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      });
      registration.current = reg;
      const subscription = await reg.pushManager.getSubscription();
      const owner = readOwner();
      const ownership = deviceOwnership({
        browserEndpoint: subscription?.endpoint ?? null,
        stored: owner,
        currentUserId: userId,
        mySubscriptionIds: mySubscriptionIds
          ? mySubscriptionIds.split(",")
          : [],
      });
      // Someone else turned reminders on here: take them off this device. This person turns
      // their own on if they want them.
      if (ownership === "someone-else" && subscription) {
        await subscription.unsubscribe().catch(() => false);
        localStorage.removeItem(OWNER_KEY);
      }
      if (!cancelled) {
        setDevice({
          supported,
          standalone: isStandalone(),
          permission: Notification.permission,
          onHere: ownership === "mine",
          subscriptionId:
            ownership === "mine" ? (owner?.subscriptionId ?? null) : null,
        });
      }
    }
    check().catch(() => {
      if (!cancelled) {
        setDevice({
          supported: false,
          standalone: isStandalone(),
          permission: "default",
          onHere: false,
          subscriptionId: null,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId, mySubscriptionIds, configured]);

  if (device === null) {
    // Same height as the card, so nothing below it moves when it appears.
    return <section aria-busy="true" className="min-h-28" />;
  }

  const state: CardState = reminderCardState({
    configured: data.configured,
    supported: device.supported,
    standalone: device.standalone,
    timeZoneSet: data.timeZoneSet,
    permission: device.permission,
    onHere: device.onHere,
  });

  function turnOn() {
    const reg = registration.current;
    const publicKey = data.publicKey;
    if (!reg || !publicKey) return;
    setMessage(null);
    const during = visit.current;
    // iOS asks for permission only when subscribing straight from the tap, so this comes first.
    const subscribing = reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlToBytes(publicKey),
    });
    startTransition(async () => {
      let subscription: PushSubscription;
      try {
        subscription = await subscribing;
      } catch {
        if (visit.current !== during) return;
        const permission = Notification.permission;
        setDevice((d) => d && { ...d, permission });
        if (permission !== "denied") {
          setMessage({
            text: "Couldn't turn reminders on. Try again.",
            tone: "error",
          });
        }
        return;
      }
      let result: Awaited<ReturnType<typeof saveReminderDevice>>;
      try {
        result = await saveReminderDevice(subscription.toJSON());
      } catch {
        result = {
          ok: false,
          error: "Couldn't turn reminders on. Check your connection.",
        };
      }
      if (!result.ok) {
        await subscription.unsubscribe().catch(() => false);
        if (visit.current === during) {
          setMessage({ text: result.error, tone: "error" });
        }
        return;
      }
      localStorage.setItem(
        OWNER_KEY,
        JSON.stringify({ userId, subscriptionId: result.subscriptionId }),
      );
      if (visit.current !== during) return;
      setDevice(
        (d) =>
          d && {
            ...d,
            permission: "granted",
            onHere: true,
            subscriptionId: result.subscriptionId,
          },
      );
      setMessage({
        text: "Reminders are on. Send a test to check they arrive.",
        tone: "info",
      });
    });
  }

  function turnOff() {
    const reg = registration.current;
    if (!reg) return;
    setMessage(null);
    const during = visit.current;
    startTransition(async () => {
      const subscription = await reg.pushManager.getSubscription();
      let result: Awaited<ReturnType<typeof removeReminderDevice>> = {
        ok: true,
      };
      if (subscription) {
        try {
          result = await removeReminderDevice(subscription.endpoint);
        } catch {
          result = {
            ok: false,
            error: "Couldn't turn reminders off. Check your connection.",
          };
        }
      }
      if (!result.ok) {
        if (visit.current === during) {
          setMessage({ text: result.error, tone: "error" });
        }
        return;
      }
      await subscription?.unsubscribe().catch(() => false);
      localStorage.removeItem(OWNER_KEY);
      if (visit.current !== during) return;
      setDevice((d) => d && { ...d, onHere: false, subscriptionId: null });
      setMessage({ text: "Reminders are off for this device.", tone: "info" });
    });
  }

  const addedOn =
    addedChange ?? addedOnHere(device.subscriptionId, data.addedOffIds);

  function changeAdded(enabled: boolean) {
    const subscriptionId = device?.subscriptionId;
    if (!subscriptionId) return;
    setMessage(null);
    setAddedChange(enabled);
    const during = visit.current;
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof setAddedNotifications>>;
      try {
        result = await setAddedNotifications({ subscriptionId, enabled });
      } catch {
        result = {
          ok: false,
          error: "Couldn't save that. Check your connection.",
        };
      }
      if (visit.current !== during) return;
      // Saved: the refreshed `data` shows it now. Not saved: show the saved setting again.
      setAddedChange(null);
      if (!result.ok) setMessage({ text: result.error, tone: "error" });
    });
  }

  function sendTest() {
    setMessage(null);
    const during = visit.current;
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof sendTestReminder>>;
      try {
        result = await sendTestReminder();
      } catch {
        result = {
          ok: false,
          error: "Couldn't send the test. Check your connection.",
        };
      }
      if (visit.current !== during) return;
      setMessage(
        result.ok
          ? { text: result.message, tone: "info" }
          : { text: result.error, tone: "error" },
      );
    });
  }

  return (
    <section
      aria-labelledby="reminders-heading"
      className="flex min-h-28 flex-col gap-2 rounded-2xl border border-zinc-200 p-4 dark:border-zinc-700"
    >
      <h2 id="reminders-heading" className="font-semibold">
        Reminders
      </h2>
      <CardBody state={state} lastCheck={data.lastCheck} />

      {state === "off" && (
        <button
          type="button"
          onClick={turnOn}
          disabled={pending}
          className="min-h-11 self-start rounded-xl bg-brand px-4 font-semibold text-white active:scale-[0.98] disabled:opacity-60"
        >
          Turn on reminders
        </button>
      )}
      {state === "on" && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={sendTest}
            disabled={pending}
            className="min-h-11 rounded-xl bg-brand px-4 font-semibold text-white active:scale-[0.98] disabled:opacity-60"
          >
            Send a test
          </button>
          <button
            type="button"
            onClick={turnOff}
            disabled={pending}
            className="min-h-11 rounded-xl px-4 font-medium text-zinc-700 active:bg-zinc-100 disabled:opacity-60 dark:text-zinc-300 dark:active:bg-zinc-800"
          >
            Turn off
          </button>
        </div>
      )}
      {state === "on" && device.subscriptionId && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={addedOn}
            disabled={pending}
            onChange={(event) => changeAdded(event.target.checked)}
            className="size-5 accent-brand"
          />
          <span>
            Also tell me when items are added
            <span className="block text-zinc-600 dark:text-zinc-400">
              When someone else in your household adds to the list. Item names
              show on the Lock Screen.
            </span>
          </span>
        </label>
      )}

      {message && (
        <p
          role={message.tone === "error" ? "alert" : "status"}
          className={`text-sm ${
            message.tone === "error"
              ? "text-red-700 dark:text-red-400"
              : "text-zinc-700 dark:text-zinc-300"
          }`}
        >
          {message.text}
        </p>
      )}
    </section>
  );
}

function CardBody({
  state,
  lastCheck,
}: {
  state: CardState;
  lastCheck: string | null;
}) {
  const text = "text-sm text-zinc-600 dark:text-zinc-400";
  switch (state) {
    case "off":
      return (
        <p className={text}>
          Get one notification in the morning, around 9, only when something may
          run low.
        </p>
      );
    case "on":
      return (
        <p className={text}>
          Reminders are on for this device.{lastCheck ? ` ${lastCheck}` : ""}
        </p>
      );
    case "no-time-zone":
      return (
        <p className={`${text} flex flex-wrap items-center gap-x-1.5`}>
          <span>
            Set your time zone first, so reminders arrive in your morning.
          </span>
          <Link
            href="/settings/household"
            className="inline-flex min-h-11 items-center font-medium text-brand-ink underline underline-offset-2"
          >
            Set your time zone
          </Link>
        </p>
      );
    case "denied":
      return (
        <p className={text}>
          Notifications are off for TapTracker. Turn them on in your iPhone’s
          Settings, under Notifications.
        </p>
      );
    case "install":
      return (
        <p className={text}>
          Open TapTracker from your Home Screen to turn on reminders.
        </p>
      );
    case "unsupported":
      return (
        <p className={text}>This browser can’t show TapTracker reminders.</p>
      );
    case "not-configured":
      return <p className={text}>Reminders aren’t set up on the server yet.</p>;
  }
}
