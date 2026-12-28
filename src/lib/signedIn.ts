import { fromHere, whoIs, type Account } from "./auth";
import { jsonError } from "./publishShared";

/** Run something for whoever is signed in, and nobody else. */
export async function signedIn(
  request: Request,
  run: (user: Account) => Promise<Response>
): Promise<Response> {
  if (request.method !== "GET" && !fromHere(request)) return jsonError("Not from here.", 403);
  try {
    const user = await whoIs(request);
    if (!user) return jsonError("Sign in first.", 401);
    const response = await run(user);
    response.headers.set("cache-control", "no-store");
    return response;
  } catch {
    return jsonError("Couldn't reach your account. Try again in a moment.", 503);
  }
}
