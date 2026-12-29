/** Tokens for other hosts, kept in this browser only when somebody asks. */
const HOSTS = ["vercel", "github"] as const;
export type TokenHost = (typeof HOSTS)[number];

const keyFor = (host: string) => `sitebuilder:token:${host}`;

/** One saved earlier for this host, or "". */
export function readToken(host: string): string {
  try {
    return localStorage.getItem(keyFor(host)) ?? "";
  } catch {
    return "";
  }
}

export function rememberToken(host: string, token: string) {
  try {
    localStorage.setItem(keyFor(host), token);
  } catch {
    // Not being able to remember it isn't worth an error.
  }
}

export function forgetToken(host: string) {
  try {
    localStorage.removeItem(keyFor(host));
  } catch {
    // Nothing can have been saved, then.
  }
}

export const savedTokens = (): TokenHost[] => HOSTS.filter((host) => readToken(host));
