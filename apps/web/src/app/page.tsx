// Placeholder home until M1 task 4 (the list page) replaces it.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3 px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[env(safe-area-inset-bottom)]">
      <h1 className="text-2xl font-semibold">TapTracker</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        Your grocery list is coming in M1. Add this page to your Home Screen
        (Share → Add to Home Screen) to try it as an app.
      </p>
    </main>
  );
}
