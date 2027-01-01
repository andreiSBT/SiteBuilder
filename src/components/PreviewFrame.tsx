"use client";

import { useEffect, useState, type RefObject } from "react";

/** One build of the preview. The id is what makes two identical builds different. */
export interface PreviewDoc {
  id: number;
  html: string;
}

/**
 * The page being edited, in its sandbox.
 *
 * Every rebuild gets a frame of its own. Giving the same frame a new document is
 * a navigation, and a navigation is a step in the browser's history — so after
 * three edits, Back went through three old previews before it left the editor.
 * The first document a frame loads doesn't count.
 *
 * A new frame is blank until it has drawn, so the old one stays on top of it
 * until then.
 */
export function PreviewFrame({
  doc,
  frame,
}: {
  doc: PreviewDoc;
  frame: RefObject<HTMLIFrameElement | null>;
}) {
  const [shown, setShown] = useState(doc);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === "sb:ready" && e.source === frame.current?.contentWindow) setShown(doc);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [doc, frame]);

  return (
    <div className="relative h-full w-full">
      {(shown.id === doc.id ? [doc] : [shown, doc]).map((d) => (
        <iframe
          key={d.id}
          ref={d.id === doc.id ? frame : undefined}
          title={d.id === doc.id ? "Live preview" : "Last preview"}
          aria-hidden={d.id !== doc.id}
          srcDoc={d.html}
          sandbox="allow-scripts"
          onLoad={() => d.id === doc.id && setShown(doc)}
          className={`absolute inset-0 h-full w-full border-0 md:rounded-xl ${
            d.id === shown.id ? "" : "pointer-events-none opacity-0"
          }`}
        />
      ))}
    </div>
  );
}
