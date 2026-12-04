import { notifyAddedSoon } from "@/features/reminders/added-send";
import { parseListRequest } from "@/features/shortcuts/request";
import { createAnonClient } from "@/lib/supabase/anon";

// Token API for iOS Shortcuts and Siri (ADR 0005, ADR 0006): add one item, by name or by
// sticker, to the key's household's list. Every reply is `{ message }`, so the shortcut can
// show it as its notification.

/** Room for the "added" notification sent about a minute after the reply (ADR 0011). */
export const maxDuration = 90;

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => undefined);
  const parsed = parseListRequest(request.headers.get("authorization"), body);
  if (!parsed.ok) {
    return Response.json(
      { message: parsed.message },
      { status: parsed.status },
    );
  }

  const supabase = createAnonClient();
  const { data, error } =
    "tagId" in parsed
      ? await supabase.rpc("add_tag_from_token", {
          key: parsed.key,
          tag: parsed.tagId,
        })
      : await supabase.rpc("add_from_token", {
          key: parsed.key,
          input: parsed.input,
        });

  if (error?.code === "28000") {
    return Response.json(
      { message: "That access key is wrong or was revoked." },
      { status: 401 },
    );
  }
  if (error?.code === "P0002") {
    return Response.json(
      {
        message:
          "This sticker isn't linked to an item. Set it up on TapTracker's Connect Shortcuts page.",
      },
      { status: 404 },
    );
  }
  if (error?.code === "22023") {
    return Response.json(
      {
        message:
          "tagId" in parsed
            ? "That isn't a TapTracker sticker."
            : "Say an item of 1 to 100 characters.",
      },
      { status: 400 },
    );
  }
  if (error) {
    return Response.json(
      { message: "TapTracker couldn't add that. Try again." },
      { status: 500 },
    );
  }
  // Tell the other members, about a minute from now (ADR 0011).
  notifyAddedSoon();
  return Response.json({ message: data });
}
