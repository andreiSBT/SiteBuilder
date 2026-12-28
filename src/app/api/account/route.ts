import { accountsReady, whoIs } from "@/lib/auth";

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
