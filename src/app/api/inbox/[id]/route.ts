import { addMessage } from "@/lib/inboxStore";

const MAX_BYTES = 20_000;

/**
 * A message from somebody's contact form.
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
  if (!message.name || !message.body || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(message.email)) {
    return reply({ error: "incomplete" }, 400);
  }

  try {
    const result = await addMessage(request, id, message);
    if (result === "missing") return reply({ error: "no such form" }, 404);
    if (result === "too-many") return reply({ error: "too many" }, 429);
    return reply({ ok: true });
  } catch {
    return reply({ error: "unavailable" }, 503);
  }
}
