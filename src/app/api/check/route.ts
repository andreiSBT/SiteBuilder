import { isPublicHost } from "@/lib/publicFetch";

/**
 * Is a published page actually reachable?
 *
 * The browser can't ask directly — another site's server won't answer a
 * cross-origin request — so this asks on its behalf and reports only the
 * status code.
 *
 * Fetching a URL someone else chose is a way to make a server knock on doors it
 * shouldn't, so the address is checked before anything is requested: public
 * http(s) only, and redirects are not followed.
 */

export async function GET(request: Request) {
  const target = new URL(request.url).searchParams.get("url") ?? "";

  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    return Response.json({ online: false, reason: "bad-url" });
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return Response.json({ online: false, reason: "bad-url" });
  }
  // This app's own address is always allowed — in development that's
  // localhost, which the check below would otherwise refuse, leaving pages
  // hosted here looking dead while you work on them.
  const self = new URL(request.url);
  const isSelf = parsed.host === self.host;
  if (!isSelf && !(await isPublicHost(parsed.hostname))) {
    return Response.json({ online: false, reason: "not-public" });
  }

  try {
    const response = await fetch(parsed.toString(), {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(6000),
      headers: { "user-agent": "Sitebuilder link check" },
    });
    // A redirect still means something is there.
    const online = response.status < 400;
    return Response.json({ online, status: response.status });
  } catch {
    return Response.json({ online: false, reason: "unreachable" });
  }
}
