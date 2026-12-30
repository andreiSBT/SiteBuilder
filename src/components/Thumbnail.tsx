"use client";

import { useEffect, useRef, useState } from "react";

const THUMB_WIDTH = 1100; // the width we pretend the page is, before scaling down

/**
 * A real render of the page, shrunk down. Scaling a full-width iframe keeps the
 * proportions honest — a thumbnail can never drift from the real site.
 */
export default function Thumbnail({
  srcDoc,
  title,
  scrolls,
}: {
  srcDoc: string;
  title: string;
  /** For looking at properly: it fills the box, and moves inside it. */
  scrolls?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ scale: 360 / THUMB_WIDTH, height: 0 });

  // However wide the card came out, the page fills it.
  useEffect(() => {
    if (!box.current) return;
    const watch = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width) setSize({ scale: width / THUMB_WIDTH, height });
    });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  return (
    <div ref={box} className={`absolute inset-0 overflow-hidden ${scrolls ? "" : "pointer-events-none"}`}>
      <iframe
        title={title}
        srcDoc={srcDoc}
        sandbox=""
        tabIndex={scrolls ? 0 : -1}
        aria-hidden={scrolls ? undefined : true}
        scrolling={scrolls ? "yes" : "no"}
        style={{
          width: THUMB_WIDTH,
          height: scrolls ? size.height / size.scale : THUMB_WIDTH * 1.3,
          maxWidth: "none",
          border: 0,
          transformOrigin: "top left",
          transform: `scale(${size.scale})`,
        }}
      />
    </div>
  );
}
