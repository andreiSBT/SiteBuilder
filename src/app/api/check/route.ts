import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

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

/**
 * Everywhere that isn't the public internet. Node's own list rather than string
 * comparisons, because one address has many spellings: `::ffff:7f00:1` is
 * 127.0.0.1, and used to get through.
 */
const NOT_PUBLIC = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  // Link-local, including the cloud metadata address.
  ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) {
  NOT_PUBLIC.addSubnet(net, bits, "ipv4");
}
for (const [net, bits] of [
  ["::", 127], ["64:ff9b::", 96], ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8],
] as const) {
  NOT_PUBLIC.addSubnet(net, bits, "ipv6");
}

const isPrivateAddress = (ip: string) => NOT_PUBLIC.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");

async function isPublicHost(hostname: string): Promise<boolean> {
  const bare = hostname.replace(/^\[|\]$/g, "");
  if (bare === "localhost" || bare.endsWith(".localhost")) return false;
  if (isIP(bare)) return !isPrivateAddress(bare);
  try {
    const addresses = await lookup(bare, { all: true });
    return addresses.length > 0 && addresses.every((a) => !isPrivateAddress(a.address));
  } catch {
    return false;
  }
}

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
