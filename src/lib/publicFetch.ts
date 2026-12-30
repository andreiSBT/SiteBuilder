import { lookup as resolve } from "node:dns";
import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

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

const bareHost = (hostname: string) => hostname.replace(/^\[|\]$/g, "");
const isLocalName = (host: string) => host === "localhost" || host.endsWith(".localhost");

export async function isPublicHost(hostname: string): Promise<boolean> {
  const bare = bareHost(hostname);
  if (isLocalName(bare)) return false;
  if (isIP(bare)) return !isPrivateAddress(bare);
  try {
    const addresses = await lookup(bare, { all: true });
    return addresses.length > 0 && addresses.every((a) => !isPrivateAddress(a.address));
  } catch {
    return false;
  }
}

/**
 * Looked up and checked in one go, by the connection itself. Checking a name first and
 * then connecting to it lets its owner give a different answer the second time.
 */
const publicLookup: LookupFunction = (hostname, options, done) => {
  resolve(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return done(error, "", 0);
    if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) {
      return done(new Error("Not a public address"), "", 0);
    }
    if (options.all) return done(null, addresses);
    done(null, addresses[0].address, addresses[0].family);
  });
};

const TIMEOUT = 10_000;
const MAX_HOPS = 4;

/**
 * Fetch something from the public web, up to a size. Null if it isn't there, isn't
 * public or is too big. For when what comes back is used, not only whether it did.
 */
export async function fetchPublic(address: string, maxBytes: number, accept: string): Promise<Uint8Array | null> {
  const until = AbortSignal.timeout(TIMEOUT);
  let url: URL;
  try {
    url = new URL(address);
    for (let hop = 0; hop < MAX_HOPS; hop++) {
      if (url.protocol !== "https:" && url.protocol !== "http:") return null;
      const bare = bareHost(url.hostname);
      // One that's already a number is never looked up, so it's checked here.
      if (isLocalName(bare) || (isIP(bare) && isPrivateAddress(bare))) return null;
      const got = await get(url, maxBytes, accept, until);
      if (!got) return null;
      if (got instanceof Uint8Array) return got;
      url = new URL(got.to, url);
    }
  } catch {
    // Unreachable, refused, or not an address.
  }
  return null;
}

function get(url: URL, maxBytes: number, accept: string, signal: AbortSignal): Promise<Uint8Array | { to: string } | null> {
  const request = url.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise((done, fail) => {
    const asked = request(
      url,
      { lookup: publicLookup, signal, headers: { accept, "user-agent": "Mozilla/5.0 (compatible; Sitebuilder)" } },
      (response) => {
        const status = response.statusCode ?? 0;
        const stop = (result: { to: string } | null) => {
          response.destroy();
          done(result);
        };
        if (status >= 300 && status < 400 && response.headers.location) return stop({ to: response.headers.location });
        if (status !== 200 || Number(response.headers["content-length"]) > maxBytes) return stop(null);
        const parts: Buffer[] = [];
        let size = 0;
        response.on("data", (part: Buffer) => {
          size += part.length;
          if (size > maxBytes) return stop(null);
          parts.push(part);
        });
        response.on("end", () => done(new Uint8Array(Buffer.concat(parts))));
        response.on("error", fail);
      }
    );
    asked.on("error", fail);
    asked.end();
  });
}
