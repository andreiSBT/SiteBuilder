import { addMessage, MAY_SHOW, publicRatings, ratingBody } from "@/lib/inboxStore";

const MAX_BYTES = 20_000;

/**
 * A message from somebody's contact form, or a rating from the stars.
 *
 * Open to any website, because that's where the forms are: a downloaded page
 * can be anywhere. It never looks at who's signed in, so there's nothing here
 * for another site to borrow. Forms send plain text, which is what lets a
 * browser post it without asking permission first.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const reply = (body: object, status = 200) =>
    Response.json(body, { status, headers: { "access-control-allow-origin": "*" } });

  const { id } = await params;
  if (Number(request.headers.get("content-length")) > MAX_BYTES) {
    return reply({ error: "too long" }, 413);
  }
  let body;
  try {
    const text = await request.text();
    if (text.length > MAX_BYTES) return reply({ error: "too long" }, 413);
    body = JSON.parse(text);
    if (!body || typeof body !== "object") throw new Error();
  } catch {
    return reply({ error: "unreadable" }, 400);
  }

  const take = (key: string, max: number) =>
    typeof body?.[key] === "string" ? body[key].replaceAll("\0", "").trim().slice(0, max) : "";

  // A box no person can see. Whoever filled it in is told it worked, so that
  // they don't go looking for why it didn't.
  if (take("website", 10)) return reply({ ok: true });

  const message = {
    name: take("name", 200),
    email: take("email", 200),
    phone: take("phone", 60),
    body: take("message", 5000),
  };
  const reachable = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(message.email);
  // The page asks for an email with the stars. One published before it did sends none, and still counts.
  const rating = "rating" in body ? Number(body.rating) : null;
  if (rating !== null) {
    if (![1, 2, 3, 4, 5].includes(rating) || (message.email && !reachable)) return reply({ error: "incomplete" }, 400);
    Object.assign(message, { phone: message.body && take("public", 3) === "yes" ? MAY_SHOW : "", body: ratingBody(rating, message.body) });
  } else if (!message.name || !message.body || !reachable) {
    return reply({ error: "incomplete" }, 400);
  }

  try {
    const result = await addMessage(request, id, message, rating !== null);
    if (result === "missing") return reply({ error: "no such form" }, 404);
    if (result === "already") return reply({ error: "already rated" }, 409);
    if (result === "too-many") return reply({ error: "too many" }, 429);
    return reply({ ok: true });
  } catch {
    return reply({ error: "unavailable" }, 503);
  }
}

/** The average rating and the picked comments, for a page that shows them. Kept for a minute, so a busy page asks the database once. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const headers = { "access-control-allow-origin": "*" };
  try {
    return Response.json(await publicRatings((await params).id), {
      headers: { ...headers, "cache-control": "public, max-age=0, s-maxage=60" },
    });
  } catch {
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
