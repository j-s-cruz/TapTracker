import { parseListRequest } from "@/features/shortcuts/request";
import { createAnonClient } from "@/lib/supabase/anon";

// Token API for iOS Shortcuts and Siri (ADR 0005): add one item to the key's household's list.
// Every reply is `{ message }`, so the shortcut can show it as its notification.
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => undefined);
  const parsed = parseListRequest(request.headers.get("authorization"), body);
  if (!parsed.ok) {
    return Response.json(
      { message: parsed.message },
      { status: parsed.status },
    );
  }

  const { data, error } = await createAnonClient().rpc("add_from_token", {
    key: parsed.key,
    input: parsed.input,
  });

  if (error?.code === "28000") {
    return Response.json(
      { message: "That access key is wrong or was revoked." },
      { status: 401 },
    );
  }
  if (error?.code === "22023") {
    return Response.json(
      { message: "Say an item of 1 to 100 characters." },
      { status: 400 },
    );
  }
  if (error) {
    return Response.json(
      { message: "TapTracker couldn't add that. Try again." },
      { status: 500 },
    );
  }
  return Response.json({ message: data });
}
