import { del } from "@vercel/blob";
import { deleteAccount, listLive } from "@/lib/accountStore";
import { accountsReady, whoIs } from "@/lib/auth";
import { sitePath } from "@/lib/liveSite";
import { signedIn } from "@/lib/signedIn";
import { forgetVisits } from "@/lib/visitStore";

/** Whether signing in is possible here, and who is signed in. */
export async function GET(request: Request) {
  const headers = { "cache-control": "no-store" };
  try {
    return Response.json({ available: accountsReady(), user: await whoIs(request) }, { headers });
  } catch {
    // Not the same as signed out: the browser mustn't act on it as if it were.
    return Response.json({ error: "Couldn't check your account." }, { status: 503, headers });
  }
}

/**
 * Delete the account and everything kept for it, live pages included.
 *
 * The pages go first: if that fails the account is still there to try again
 * with, whereas the other way round nobody would be left who could remove them.
 */
export function DELETE(request: Request) {
  return signedIn(request, async (user) => {
    const pages = await listLive(user.id);
    if (pages.length) {
      await del(pages.map(sitePath));
      await forgetVisits(pages);
    }
    await deleteAccount(user.id);
    return Response.json({ ok: true });
  });
}
