import { jsonError } from "@/lib/publishShared";
import { cancelLink, makeLink, removePerson, sharesOf, type LinkKind } from "@/lib/shareStore";
import { signedIn } from "@/lib/signedIn";

const isKind = (kind: unknown): kind is LinkKind => kind === "join" || kind === "hand";

/** Who's on one of your sites, and which links to it are out. */
export function GET(request: Request) {
  return signedIn(request, async (user) => {
    const shares = await sharesOf(user.id, new URL(request.url).searchParams.get("id") ?? "");
    return shares ? Response.json(shares) : jsonError("That site isn't in your account yet.", 404);
  });
}

/** Make a link that lets somebody in, or gives the site away. */
export function POST(request: Request) {
  return signedIn(request, async (user) => {
    const body = await request.json().catch(() => null);
    if (typeof body?.id !== "string" || !isKind(body.kind)) return jsonError("That request didn't make sense.");
    const made = await makeLink(user.id, body.id, body.kind);
    return "refused" in made ? jsonError(made.refused, 409) : Response.json(made);
  });
}

/** Take a link back, or somebody off a site. */
export function DELETE(request: Request) {
  return signedIn(request, async (user) => {
    const body = await request.json().catch(() => null);
    if (typeof body?.id !== "string") return jsonError("That request didn't make sense.");
    if (isKind(body.kind)) await cancelLink(user.id, body.id, body.kind);
    else if (typeof body.person === "string") await removePerson(user.id, body.id, body.person);
    else return jsonError("That request didn't make sense.");
    return Response.json({ ok: true });
  });
}
