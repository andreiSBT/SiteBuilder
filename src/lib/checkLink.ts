import { normalizeUrl } from "./blocks";
import { lookAt } from "./liveClient";

/**
 * What's wrong with a link somebody typed, in words, or null if it's fine.
 *
 * Only web addresses can be looked at. An email, a phone number, a page of this
 * site or a file beside it is taken as it comes.
 */
export async function linkProblem(typed: string): Promise<string | null> {
  const url = normalizeUrl(typed.trim());
  if (!/^https?:/i.test(url)) return null;
  const shown = url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  try {
    const found = await lookAt(url);
    if (found === "page") return null;
    return found === "nothing"
      ? `There's no page at ${shown}. Check the spelling.`
      : `${shown} is there, but it isn't working right now.`;
  } catch (e) {
    return e instanceof Error ? e.message : "Couldn't check that address.";
  }
}
