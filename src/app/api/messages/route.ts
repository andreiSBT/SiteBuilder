import { deleteMessage, markRead, readInbox, showComment } from "@/lib/inboxStore";
import { jsonError } from "@/lib/publishShared";
import { signedIn } from "@/lib/signedIn";

const VALID_ID = /^\d{1,18}$/;

export function GET(request: Request) {
  return signedIn(request, async (user) => Response.json(await readInbox(user.id)));
}

/** Mark one as read, or as not. Or put a comment on the page, or take it off. */
export function PATCH(request: Request) {
  return signedIn(request, async (user) => {
    const body = await request.json().catch(() => null);
    if (!VALID_ID.test(body?.id)) return jsonError("Which message?");
    if (typeof body.onPage === "boolean") await showComment(user.id, body.id, body.onPage);
    else await markRead(user.id, body.id, body.read !== false);
    return Response.json({ ok: true });
  });
}

export function DELETE(request: Request) {
  return signedIn(request, async (user) => {
    const id = new URL(request.url).searchParams.get("id") ?? "";
    if (!VALID_ID.test(id)) return jsonError("Which message?");
    await deleteMessage(user.id, id);
    return Response.json({ ok: true });
  });
}
