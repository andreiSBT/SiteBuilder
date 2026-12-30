import { accountsReady, fromHere, whoIs } from "@/lib/auth";
import { jsonError } from "@/lib/publishShared";
import { acceptLink, lookAtLink } from "@/lib/shareStore";
import { signedIn } from "@/lib/signedIn";

const tokenIn = async (request: Request) => {
  const body = await request.json().catch(() => null);
  return typeof body?.token === "string" && body.token.length < 100 ? (body.token as string) : "";
};

/** What a link is for. Anyone who has it may ask: that's how they decide to sign in. */
export async function POST(request: Request) {
  if (!fromHere(request)) return jsonError("Not from here.", 403);
  if (!accountsReady()) return jsonError("Accounts aren't switched on here.", 503);
  try {
    const user = await whoIs(request);
    const invite = await lookAtLink(await tokenIn(request), user?.id ?? null);
    return invite
      ? Response.json(invite, { headers: { "cache-control": "no-store" } })
      : jsonError("This link doesn't work any more. Ask for a new one.", 404);
  } catch {
    return jsonError("Couldn't open the link. Try again in a moment.", 503);
  }
}

/** Say yes to it. */
export function PUT(request: Request) {
  return signedIn(request, async (user) => {
    const accepted = await acceptLink(user.id, await tokenIn(request));
    return "refused" in accepted ? jsonError(accepted.refused, 409) : Response.json(accepted);
  });
}
