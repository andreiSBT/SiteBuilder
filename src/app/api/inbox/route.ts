import { createInbox } from "@/lib/inboxStore";
import { signedIn } from "@/lib/signedIn";

/** Somewhere for a site's contact form to send to. */
export function POST(request: Request) {
  return signedIn(request, async (user) => {
    const body = await request.json().catch(() => null);
    const name = typeof body?.name === "string" ? body.name.replaceAll("\0", "").slice(0, 200) : "";
    return Response.json({ id: await createInbox(user.id, name || "Untitled") });
  });
}
