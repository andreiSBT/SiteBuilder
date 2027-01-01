"use client";

import { useEffect, useRef, useState } from "react";

export type MenuItem =
  | { label: string; hint?: React.ReactNode; badge?: number; onClick: () => void }
  | "line";

/** A button with everything that doesn't need one of its own behind it. */
export default function Menu({
  label,
  items,
  dot,
}: {
  label: string;
  items: MenuItem[];
  /** Something in here is waiting to be looked at. */
  dot?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const close = () => setOpen(false);
    const onPress = (e: MouseEvent) => {
      if (!(e.target instanceof Node && root.current?.contains(e.target))) close();
    };
    window.addEventListener("mousedown", onPress);
    // A press inside the preview is never heard out here, but it takes the focus.
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("mousedown", onPress);
      window.removeEventListener("blur", close);
    };
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape" || e.key === "Tab") {
      // Only this closes: Escape also lets go of the selected block.
      e.stopPropagation();
      setOpen(false);
      if (e.key === "Escape") button.current?.focus();
      return;
    }
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = [...root.current!.querySelectorAll<HTMLElement>("[role=menuitem]")];
    const at = all.indexOf(document.activeElement as HTMLElement);
    all[(at + step + all.length) % all.length]?.focus();
  };

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <button
        ref={button}
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        className={`relative grid h-8 w-8 place-items-center pointer-coarse:h-9 rounded-md text-slate-600 transition hover:bg-slate-100 ${
          open ? "bg-slate-100" : ""
        }`}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true" className="h-4 w-4" fill="currentColor">
          <circle cx="3" cy="8" r="1.4" />
          <circle cx="8" cy="8" r="1.4" />
          <circle cx="13" cy="8" r="1.4" />
        </svg>
        {dot && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-rose-500" />}
      </button>

      {open && (
        <div
          role="menu"
          aria-label={label}
          className="absolute right-0 top-full z-[96] mt-1.5 max-h-[calc(100dvh-4rem)] w-56 overflow-y-auto overscroll-contain rounded-lg border border-slate-200 bg-white p-1 shadow-xl"
        >
          {items.map((item, i) =>
            item === "line" ? (
              <div key={i} className="my-1 border-t border-slate-100" />
            ) : (
              <button
                key={item.label}
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.onClick();
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] pointer-coarse:py-2.5 pointer-coarse:text-[15px] text-slate-700 outline-none transition hover:bg-slate-100 focus-visible:bg-slate-100"
              >
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {!!item.badge && (
                  <span className="rounded-full bg-indigo-600 px-1.5 py-px text-[10px] font-semibold text-white">
                    {item.badge}
                  </span>
                )}
                {item.hint && <span className="text-xs text-slate-400">{item.hint}</span>}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}
