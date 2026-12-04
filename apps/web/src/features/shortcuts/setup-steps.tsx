// Step-by-step setup of the one "Add to TapTracker" shortcut (ADR 0004, ADR 0005). Static text:
// the key is pasted in by hand, so it never appears on this page after it's created.

import type { ReactNode } from "react";

import { API_URL } from "./site";

const STEPS: { title: string; body: ReactNode }[] = [
  {
    title: "Make a new shortcut",
    body: (
      <>
        Open the <b>Shortcuts</b> app, tap <b>+</b>, then tap the name at the
        top and rename it <b>Add to TapTracker</b>. Siri runs a shortcut by its
        name, so this is what you’ll say.
      </>
    ),
  },
  {
    title: "Let it receive text",
    body: (
      <>
        Open the shortcut’s <b>Details</b> (the name menu at the top, or ⓘ at
        the bottom on older iOS) and turn on <b>Show in Share Sheet</b>. In the{" "}
        <b>Receive … input</b> block that appears at the top, set the input type
        to <b>Text</b> only and <b>If there’s no input</b> to <b>Continue</b>.
        Sticker automations send their sticker this way.
      </>
    ),
  },
  {
    title: "Ask when nothing was sent",
    body: (
      <>
        Add an <b>If</b> action: <b>If Shortcut Input has any value</b>. In the
        first branch add a <b>Text</b> action containing the{" "}
        <b>Shortcut Input</b> variable. Under <b>Otherwise</b> add{" "}
        <b>Ask for Text</b> with the prompt <b>What do you need?</b>. The If
        block’s result (<b>If Result</b>) is now the item either way.
      </>
    ),
  },
  {
    title: "Send it to TapTracker",
    body: (
      <>
        After <b>End If</b>, add <b>Get Contents of URL</b> and set the URL to{" "}
        <code className="font-mono break-all">{API_URL}</code>. Tap the arrow to
        show more:
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            <b>Method</b>: POST
          </li>
          <li>
            <b>Headers</b>: add one. Key <code>Authorization</code>, value{" "}
            <code>Bearer </code> followed by your key (one space after
            “Bearer”).
          </li>
          <li>
            <b>Request Body</b>: JSON. Add a <b>Text</b> field with key{" "}
            <code>input</code> and value the <b>If Result</b> variable.
          </li>
        </ul>
      </>
    ),
  },
  {
    title: "Read the reply",
    body: (
      <>
        Add <b>Get Dictionary Value</b>: Get <b>Value</b> for <b>message</b> in{" "}
        <b>Contents of URL</b>.
      </>
    ),
  },
  {
    title: "Show it",
    body: (
      <>
        Add <b>Show Notification</b> with the <b>Dictionary Value</b>. Tap{" "}
        <b>Done</b>.
      </>
    ),
  },
];

export function SetupSteps() {
  return (
    <section aria-labelledby="setup-heading" className="flex flex-col gap-3">
      <h2 id="setup-heading" className="text-lg font-semibold">
        Build the shortcut on your iPhone
      </h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Once, on each iPhone. Create a key above first and keep it ready to
        paste.
      </p>
      <ol className="flex flex-col gap-3">
        {STEPS.map((step, i) => (
          <li
            key={step.title}
            className="flex gap-3 rounded-2xl bg-zinc-50 p-4 dark:bg-zinc-900"
          >
            <span
              aria-hidden
              className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-semibold text-white"
            >
              {i + 1}
            </span>
            <div className="min-w-0 text-sm leading-relaxed">
              <p className="font-semibold">{step.title}</p>
              <div className="mt-1 text-zinc-700 dark:text-zinc-300">
                {step.body}
              </div>
            </div>
          </li>
        ))}
      </ol>
      <div className="rounded-2xl border border-zinc-200 p-4 text-sm leading-relaxed dark:border-zinc-800">
        <p className="font-semibold">Try it</p>
        <p className="mt-1 text-zinc-700 dark:text-zinc-300">
          Say <b>“Hey Siri, add to TapTracker”</b>, then answer “What do you
          need?” with an item, like “eggs”. You’ll see “Added Eggs to your
          list”, or “Eggs is already on your list”. You can also run it from the
          Shortcuts app or a Home Screen icon.
        </p>
      </div>
      <div className="rounded-2xl border border-zinc-200 p-4 text-sm leading-relaxed dark:border-zinc-800">
        <p className="font-semibold">Optional: text someone right away</p>
        <p className="mt-1 text-zinc-700 dark:text-zinc-300">
          TapTracker tells the rest of your household about a minute after an
          add. For an instant iMessage from Siri and sticker taps, add{" "}
          <b>Send Message</b> after Show Notification, with the message set to
          the <b>Dictionary Value</b> and the person as recipient. Use the
          Dictionary Value (plain text): if the message is a Shortcut Result,
          iOS opens a draft instead of sending it. It also texts “… is already
          on your list”; to skip that, put Send Message inside{" "}
          <b>If Dictionary Value begins with Added</b>. If they get this text,
          they can turn off “Also tell me when items are added” on Running low.
        </p>
      </div>
    </section>
  );
}
