// Writing a sticker and its per-sticker NFC automation (ADR 0001, ADR 0006). The automation
// passes the sticker's URL into the "Add to TapTracker" shortcut, which sends it as `input`;
// the API recognises a sticker URL, so the shortcut itself doesn't change.

import type { ReactNode } from "react";

const STEPS: { title: string; body: ReactNode }[] = [
  {
    title: "Write the sticker (optional)",
    body: (
      <>
        The automation recognises the sticker itself, so a blank sticker works
        on phones set up below. Writing its URL only adds a fallback: phones
        without the automation can open the sticker’s web page. To write it,
        copy the sticker’s URL above. In an NFC writer app such as{" "}
        <b>NFC Tools</b>, tap <b>Write</b> → <b>Add a record</b> →{" "}
        <b>URL / URI</b>, paste the URL and tap <b>OK</b>. Tap <b>Write</b> and
        hold the top of your iPhone to the sticker. Don’t lock the sticker: then
        it can be rewritten if the format ever changes.
      </>
    ),
  },
  {
    title: "Start an NFC automation",
    body: (
      <>
        In the <b>Shortcuts</b> app, open the <b>Automation</b> tab and tap{" "}
        <b>+</b>. Scroll down and tap <b>NFC</b>, tap <b>Scan</b> and hold your
        iPhone to the sticker. Name it after the item (e.g. <b>Milk sticker</b>)
        and tap <b>OK</b>.
      </>
    ),
  },
  {
    title: "Run it without asking",
    body: (
      <>
        Choose <b>Run Immediately</b> and turn off <b>Notify When Run</b>{" "}
        (TapTracker’s own notification says what happened). Tap <b>Next</b>,
        then the empty option at the top: <b>New Blank Automation</b>,{" "}
        <b>Create New Shortcut</b> or <b>Add Action</b>, depending on your iOS.
        Don’t pick Add to TapTracker from the list below it: that leaves no room
        for the Text action.
      </>
    ),
  },
  {
    title: "Send this sticker",
    body: (
      <>
        Tap <b>Add Action</b>, search for <b>Text</b> and add it. Paste the
        sticker’s URL into the Text action.
      </>
    ),
  },
  {
    title: "Run Add to TapTracker",
    body: (
      <>
        Add the <b>Run Shortcut</b> action, tap <b>Shortcut</b> and pick{" "}
        <b>Add to TapTracker</b>. It should read “Run Add to TapTracker with{" "}
        <b>Text</b>”. Tap <b>Done</b>.
      </>
    ),
  },
];

export function StickerSteps() {
  return (
    <section
      aria-labelledby="sticker-steps-heading"
      className="flex flex-col gap-3"
    >
      <h2 id="sticker-steps-heading" className="text-lg font-semibold">
        Set up a sticker on your iPhone
      </h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        For each sticker, on each iPhone, after building the Add to TapTracker
        shortcut below. About a minute per sticker. NTAG215 or NTAG213 stickers
        work.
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
          With your iPhone unlocked, hold it to the sticker. You’ll see “Added
          Milk to your list”, or “Milk is already on your list”. On a phone
          without the automation, the sticker offers to open its web address
          instead; that page adds the item once you’re signed in.
        </p>
      </div>
    </section>
  );
}
