import { betterAuth } from "better-auth";
import { getPool } from "./db";

/**
 * Accounts are optional, like Claude is: without all of these the app works as
 * it always did, and simply never offers to sign anybody in.
 */
export const accountsReady = () =>
  !!(
    process.env.DATABASE_URL &&
    process.env.BETTER_AUTH_SECRET &&
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET
  );

function build() {
  // Google is only asked who somebody is. The keys it hands back would let us
  // ask again later, which nothing here does, so they aren't kept.
  const forgetTokens = async <T extends object>(account: T) => ({
    data: { ...account, accessToken: null, refreshToken: null, idToken: null },
  });

  return betterAuth({
    database: getPool(),
    // The address comes from the request, because the app has several. Only
    // these are believed. SITE_HOST is for a domain of its own, one day.
    baseURL: {
      allowedHosts: [
        "localhost:*",
        "sitebuilder-app.vercel.app",
        "sitebuilder-cyan.vercel.app",
        ...(process.env.SITE_HOST ? [process.env.SITE_HOST] : []),
      ],
    },
    socialProviders: {
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID ?? "",
        clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
        // On a shared computer, never sign in as whoever was here last.
        prompt: "select_account",
      },
    },
    session: { cookieCache: { enabled: true, maxAge: 5 * 60 } },
    databaseHooks: {
      account: { create: { before: forgetTokens }, update: { before: forgetTokens } },
    },
  });
}

let auth: ReturnType<typeof build> | null = null;

export function getAuth() {
  auth ??= build();
  return auth;
}

export type Account = { id: string; name: string; email: string };

/** Who is asking, or null. */
export async function whoIs(request: Request): Promise<Account | null> {
  if (!accountsReady()) return null;
  const session = await getAuth().api.getSession({ headers: request.headers });
  return session
    ? { id: session.user.id, name: session.user.name, email: session.user.email }
    : null;
}

/**
 * Did this come from the app itself?
 *
 * Published pages are served from the same host and can run any script. They're
 * sandboxed, so the browser calls their origin "null" and keeps the cookie back
 * — this is the second lock on that door.
 */
export function fromHere(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try {
    return !!origin && new URL(origin).host === host;
  } catch {
    return false;
  }
}
