import { keyMatches, VALID_ID } from "@/lib/liveSite";
import { jsonError } from "@/lib/publishShared";
import { MAX_PASSWORD, MIN_PASSWORD, makeLock, readPage } from "@/lib/siteLock";
import { storePage } from "@/lib/storePage";

/** Put a password on a page, change it, or take it off with `null`. */
export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  const id = body?.id;
  const refused = () => jsonError("Only the person who made this page can change it.", 403);
  if (typeof id !== "string" || !VALID_ID.test(id)) return refused();
  try {
    if (!(await keyMatches(id, body.editKey))) return refused();
  } catch {
    return jsonError("Couldn't change the password. Try again in a moment.", 502);
  }
  const { password } = body;
  if (password !== null) {
    if (typeof password !== "string" || password.length < MIN_PASSWORD) {
      return jsonError(`Make it at least ${MIN_PASSWORD} characters long.`);
    }
    if (password.length > MAX_PASSWORD) return jsonError("That password is too long.");
  }
  try {
    const page = await readPage(id);
    if (!page) return jsonError("That page has been taken down.", 410);
    await storePage(id, page.html, password === null ? null : await makeLock(password));
  } catch {
    return jsonError("Couldn't change the password. Try again in a moment.", 502);
  }
  return Response.json({ locked: password !== null });
}
