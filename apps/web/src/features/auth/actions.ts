"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { normalizeCode, normalizeEmail, safeRedirectPath } from "./validation";

// Sign-in with a 6-digit email code (ADR 0004): works inside the installed iPhone app, where
// an emailed link would open in Safari instead and sign in the wrong place.

export type RequestCodeState = { email: string | null; error: string | null };
export type VerifyCodeState = { error: string | null };

/** Step 1: email a sign-in code. Creates the account (and its household) on first use. */
export async function requestCode(
  _previous: RequestCodeState,
  formData: FormData,
): Promise<RequestCodeState> {
  const email = normalizeEmail(String(formData.get("email") ?? ""));
  if (!email) {
    return { email: null, error: "Enter a valid email address." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true },
  });

  if (error) {
    return {
      email: null,
      error:
        error.status === 429
          ? "Too many codes requested. Wait a minute, then try again."
          : "Couldn't send a code right now. Try again in a moment.",
    };
  }
  return { email, error: null };
}

/** Step 2: check the code; on success the session cookie is set and we go to `next`. */
export async function verifyCode(
  _previous: VerifyCodeState,
  formData: FormData,
): Promise<VerifyCodeState> {
  const email = normalizeEmail(String(formData.get("email") ?? ""));
  const code = normalizeCode(String(formData.get("code") ?? ""));
  if (!email) {
    return { error: "Start again with your email address." };
  }
  if (!code) {
    return { error: "Enter the 6-digit code from the email." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    email,
    token: code,
    type: "email",
  });

  if (error) {
    return {
      error:
        error.status === 429
          ? "Too many tries. Wait a minute, then try again."
          : "That code is wrong or has expired. Check the latest email, or send a new code.",
    };
  }

  redirect(safeRedirectPath(String(formData.get("next") ?? "")));
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  // Turn reminders off for the devices this session turned them on for (ADR 0009). This works
  // even when the device can't unsubscribe itself. If it fails, sending still checks that the
  // session exists, and the session ends below.
  await supabase.rpc("delete_session_push_subscriptions");
  await supabase.auth.signOut();
  redirect("/sign-in");
}
