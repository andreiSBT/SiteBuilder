import { accountsReady, getAuth } from "@/lib/auth";

/** Everything to do with signing in and out, handled by Better Auth. */
const handle = (request: Request) =>
  accountsReady() ? getAuth().handler(request) : new Response("Not found", { status: 404 });

export { handle as GET, handle as POST };
