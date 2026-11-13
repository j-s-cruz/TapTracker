"use client";

import { useActionState, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  requestCode,
  verifyCode,
  type RequestCodeState,
  type VerifyCodeState,
} from "./actions";
import { CODE_LENGTH } from "./validation";

const initialRequest: RequestCodeState = { email: null, error: null };
const initialVerify: VerifyCodeState = { error: null };

/** Two steps on one screen: email, then the 6-digit code that was emailed. */
export function SignInForm() {
  const next = useSearchParams().get("next") ?? "/";
  const [requested, requestAction, requesting] = useActionState(
    requestCode,
    initialRequest,
  );
  const [verified, verifyAction, verifying] = useActionState(
    verifyCode,
    initialVerify,
  );
  const [changingEmail, setChangingEmail] = useState(false);

  const codeStep = requested.email !== null && !changingEmail;

  if (!codeStep) {
    return (
      <form
        action={requestAction}
        onSubmit={() => setChangingEmail(false)}
        className="flex flex-col gap-3"
      >
        <label htmlFor="email" className="text-sm font-medium">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          required
          defaultValue={requested.email ?? ""}
          placeholder="you@example.com"
          className={inputClass}
        />
        <ErrorText message={requested.error} />
        <button type="submit" disabled={requesting} className={buttonClass}>
          {requesting ? "Sending…" : "Send me a code"}
        </button>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-zinc-600 dark:text-zinc-400">
        We emailed a {CODE_LENGTH}-digit code to{" "}
        <span className="font-medium text-zinc-900 dark:text-zinc-100">
          {requested.email}
        </span>
        .
      </p>
      <form action={verifyAction} className="flex flex-col gap-3">
        <input type="hidden" name="email" value={requested.email ?? ""} />
        <input type="hidden" name="next" value={next} />
        <label htmlFor="code" className="text-sm font-medium">
          Code
        </label>
        <input
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 \-]*"
          maxLength={CODE_LENGTH + 2}
          required
          autoFocus
          placeholder="123456"
          className={`${inputClass} text-center text-2xl tracking-[0.4em]`}
        />
        <ErrorText message={verified.error} />
        <button type="submit" disabled={verifying} className={buttonClass}>
          {verifying ? "Checking…" : "Sign in"}
        </button>
      </form>
      <div className="flex justify-between text-sm">
        <button
          type="button"
          onClick={() => setChangingEmail(true)}
          className={linkClass}
        >
          Use a different email
        </button>
        <form action={requestAction}>
          <input type="hidden" name="email" value={requested.email ?? ""} />
          <button type="submit" disabled={requesting} className={linkClass}>
            {requesting ? "Sending…" : "Send a new code"}
          </button>
        </form>
      </div>
    </div>
  );
}

function ErrorText({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm text-red-700 dark:text-red-400">
      {message}
    </p>
  );
}

const inputClass =
  "w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-base outline-none focus:border-[#1d9e75] focus:ring-2 focus:ring-[#1d9e75]/30 dark:border-zinc-700 dark:bg-zinc-900";
const buttonClass =
  "w-full rounded-xl bg-[#1d9e75] px-4 py-3 text-base font-semibold text-white active:opacity-80 disabled:opacity-60";
const linkClass =
  "text-[#0f6e51] underline-offset-2 hover:underline disabled:opacity-60 dark:text-[#5dcaa5]";
