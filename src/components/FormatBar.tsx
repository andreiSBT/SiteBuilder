"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FONT_OPTIONS, normalizeUrl } from "@/lib/blocks";
import { linkProblem } from "@/lib/checkLink";
import ColorPicker from "./ColorPicker";
import Select from "./Select";
import { Tip } from "./Tooltip";

const SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64, 80, 120];

export type SelectionState = {
  active: boolean;
  rich: boolean;
  collapsed: boolean;
  /** Where the words are, in the preview frame's own coordinates. */
  rect: { top: number; left: number; width: number; height: number };
  /** Where that frame is on screen, so the two can be added together. */
  frame: { top: number; left: number; width: number };
  font: string;
  size: string;
  /** The link the caret is inside, if it's inside one. */
  link: { href: string; look: boolean } | null;
};

export type Command =
  | { type: "sb:cmd"; cmd: "exec"; value: string }
  | { type: "sb:cmd"; cmd: "font"; value: string }
  | { type: "sb:cmd"; cmd: "size"; value: string }
  | { type: "sb:cmd"; cmd: "color"; value: string }
  | { type: "sb:cmd"; cmd: "link"; value: { href: string; look: boolean } }
  | { type: "sb:cmd"; cmd: "unlink" };

/**
 * Floats above the words being edited.
 *
 * Rendered into <body> rather than into the preview panel: as a child of the
 * panel it was clipped by the panel's own scrolling, and painted underneath the
 * side panels. Fixed position plus a portal means nothing can cover it.
 *
 * The app's stacking order, highest last:
 *   preview 50 · format bar 95 · its dropdowns 110 ·
 *   dialogs 130 · tooltips 140
 */
export default function FormatBar({
  selection,
  inheritedFontLabel,
  inheritedSizeLabel,
  pages,
  onCommand,
}: {
  selection: SelectionState;
  inheritedFontLabel: string;
  inheritedSizeLabel: string;
  /** This site's pages, so a link can point at one without typing a URL. */
  pages: { name: string; slug: string }[];
  onCommand: (command: Command) => void;
}) {
  const [color, setColor] = useState("#111827");
  const [showColor, setShowColor] = useState(false);
  const [showLink, setShowLink] = useState(false);
  const [href, setHref] = useState("");
  const [look, setLook] = useState(false);
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const existing = selection.link;
  const nothingSelected = selection.collapsed;

  // Opening the panel on a link that already exists fills it in, so "make it a
  // button" doesn't mean typing the address out again. Done here rather than in
  // an effect: it's a thing that happens when you click, not a thing the two
  // states have to be kept agreeing on.
  const toggleLinkPanel = () => {
    setShowLink((open) => {
      if (!open) {
        setHref(existing?.href ?? "");
        setLook(existing?.look ?? false);
        setProblem(null);
      }
      return !open;
    });
  };

  // ⌘K, pressed in the frame where the words are.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === "sb:key" && e.data.press === "link" && (!nothingSelected || existing)) {
        toggleLinkPanel();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  });

  const exec = (value: string) => onCommand({ type: "sb:cmd", cmd: "exec", value });

  const sizes = SIZES.includes(Number(selection.size)) || selection.size === "0"
    ? SIZES
    : [...SIZES, Number(selection.size)].sort((a, b) => a - b);

  const [viewport, setViewport] = useState({ width: 1280, bottom: 800 });
  useEffect(() => {
    // A phone's keyboard covers the bottom of the window without resizing it, and
    // only the visual viewport says so.
    const seen = window.visualViewport;
    const measure = () =>
      setViewport({
        width: window.innerWidth,
        bottom: seen ? seen.offsetTop + seen.height : window.innerHeight,
      });
    measure();
    window.addEventListener("resize", measure);
    seen?.addEventListener("resize", measure);
    seen?.addEventListener("scroll", measure);
    return () => {
      window.removeEventListener("resize", measure);
      seen?.removeEventListener("resize", measure);
      seen?.removeEventListener("scroll", measure);
    };
  }, []);

  /** What's selected right now, for after a wait. Null once the bar has gone. */
  const latest = useRef<SelectionState | null>(selection);
  useEffect(() => {
    latest.current = selection;
    return () => {
      latest.current = null;
    };
  }, [selection]);

  const apply = async (anyway = false) => {
    const target = normalizeUrl(href.trim());
    if (!target || checking) return;
    // Only how it looks is changing.
    if (!anyway && target !== existing?.href) {
      const { width, height } = selection.rect;
      setChecking(true);
      setProblem(null);
      const wrong = await linkProblem(target);
      const now = latest.current;
      if (!now) return;
      setChecking(false);
      if (wrong) return setProblem(`${wrong} Nothing has changed.`);
      // The link goes on whatever is selected when it lands, and that's something else now.
      if (now.rect.width !== width || now.rect.height !== height || now.link?.href !== existing?.href) {
        return setProblem("You've selected something else since. Press it again to link that.");
      }
    }
    onCommand({ type: "sb:cmd", cmd: "link", value: { href: target, look } });
    setShowLink(false);
  };

  const wanted = {
    top: selection.frame.top + selection.rect.top - 46,
    left: selection.frame.left + selection.rect.left,
  };
  // Keep it on screen: below the words if there's no room above, and never past
  // the right-hand edge.
  let top =
    wanted.top < 8 ? selection.frame.top + selection.rect.top + selection.rect.height + 8 : wanted.top;
  // Under 1024px a panel can be up beside the page, and this stays off it.
  const small = viewport.width < 1024;
  const pageRight = small ? selection.frame.left + selection.frame.width : viewport.width;
  // Its buttons are bigger for fingers, so it's longer there.
  const left = Math.max(8, Math.min(wanted.left, pageRight - (small ? 560 : 470)));

  // Too narrow for one row, so it's two, right across. Under the words, because
  // a phone puts its own Copy and Paste over them.
  const narrow = small && selection.frame.width < 576;
  // With only a caret nearly all of it is greyed out, and it's in the way.
  if (small && nothingSelected && !existing && !showLink && !showColor) return null;
  if (narrow) {
    const start = selection.frame.top + selection.rect.top;
    const needs = showLink || showColor ? 350 : 96;
    const under = start + selection.rect.height + 14;
    const over = start - 96 - 50;
    top = under + needs <= viewport.bottom ? under : needs === 96 && over >= 8 ? over : viewport.bottom - needs;
    top = Math.max(8, top);
  }

  return createPortal(
    <div
      className="fixed z-[95] flex flex-col"
      style={narrow ? { top, left: selection.frame.left + 8, width: selection.frame.width - 16 } : { top, left }}
      onMouseDown={(e) => {
        // Pressing a button mustn't take the caret out of the page. A box you
        // type in has to be let through, though: cancelling that press left the
        // address box impossible to click into, so a link could only ever go to
        // one of the site's own pages.
        if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
      }}
    >
      <div className={`flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-1 shadow-lg ${narrow ? "flex-wrap justify-between gap-y-1" : ""}`}>
        <ToolButton label="Bold" disabled={nothingSelected} onClick={() => exec("bold")}>
          <b>B</b>
        </ToolButton>
        <ToolButton label="Italic" disabled={nothingSelected} onClick={() => exec("italic")}>
          <i>I</i>
        </ToolButton>
        <ToolButton label="Underline" disabled={nothingSelected} onClick={() => exec("underline")}>
          <u>U</u>
        </ToolButton>
        <ToolButton
          label="Strikethrough"
          disabled={nothingSelected}
          onClick={() => exec("strikeThrough")}
        >
          <s>S</s>
        </ToolButton>

        <span className="mx-0.5 h-5 w-px bg-slate-200" />

        <div className={narrow ? "order-last w-[calc(50%-2px)]" : "w-[132px]"}>
          <Select
            value={selection.font}
            ariaLabel="Font for the selected words"
            options={[{ value: "", label: inheritedFontLabel }, ...FONT_OPTIONS]}
            onChange={(value) => onCommand({ type: "sb:cmd", cmd: "font", value })}
          />
        </div>
        <div className={narrow ? "order-last w-[calc(50%-2px)]" : "w-[116px]"}>
          <Select
            value={selection.size}
            ariaLabel="Size of the selected words"
            options={[
              { value: "0", label: inheritedSizeLabel },
              ...sizes.map((n) => ({ value: String(n), label: `${n} px` })),
            ]}
            onChange={(value) => onCommand({ type: "sb:cmd", cmd: "size", value })}
          />
        </div>

        <Tip label="Colour for the selected words">
          <button
            type="button"
            onClick={() => setShowColor((o) => !o)}
            className="flex items-center gap-1 rounded border border-slate-300 px-1.5 py-1 text-[11px] text-slate-700 hover:bg-slate-100 pointer-coarse:px-2.5 pointer-coarse:py-2"
          >
            <span
              className="h-3 w-3 rounded-sm border border-slate-300"
              style={{ background: color }}
            />
            <span className="text-[9px] text-slate-400">▼</span>
          </button>
        </Tip>

        <Tip label={existing ? "Change this link" : "Turn the selected words into a link"}>
          <button
            type="button"
            disabled={nothingSelected && !existing}
            onClick={toggleLinkPanel}
            className={`h-7 rounded px-1.5 text-xs transition pointer-coarse:h-9 pointer-coarse:px-2.5 hover:bg-slate-100 disabled:opacity-30 ${
              existing ? "bg-indigo-50 text-indigo-700" : "text-slate-700"
            }`}
          >
            🔗
          </button>
        </Tip>

        <span className="mx-0.5 h-5 w-px bg-slate-200" />

        <ToolButton
          label="Remove all formatting from the selection"
          disabled={nothingSelected}
          onClick={() => exec("removeFormat")}
        >
          <span className="text-[10px]">✕</span>
        </ToolButton>
      </div>

      {showLink && (
        <div className="mt-1 w-72 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
          <label className="mb-1 block text-[11px] font-medium text-slate-600">
            Where it goes
          </label>
          <input
            data-native-undo
            autoFocus
            aria-label="Where the link goes"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            value={href}
            placeholder="example.com or an email address"
            readOnly={checking}
            onChange={(e) => {
              setHref(e.target.value);
              setProblem(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") apply();
            }}
            className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs outline-none focus:border-indigo-500"
          />
          {pages.length > 0 && (
            <div className="mt-1.5">
              <Select
                value=""
                ariaLabel="A page in this site"
                options={[
                  { value: "", label: "…or a page in this site" },
                  ...pages.map((p) => ({ value: `#${p.slug}`, label: p.name })),
                ]}
                onChange={(value) => {
                  if (!value || checking) return;
                  setHref(value);
                  setProblem(null);
                }}
              />
            </div>
          )}
          <button
            type="button"
            onClick={() => setLook((o) => !o)}
            className="mt-2 flex w-full items-center gap-2 rounded px-1 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
          >
            <span
              className={`flex h-3.5 w-3.5 items-center justify-center rounded border text-[9px] ${
                look ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300"
              }`}
            >
              {look ? "✓" : ""}
            </span>
            Make it look like a button
          </button>
          {problem && (
            <div role="alert" className="mt-2 break-words rounded-md bg-rose-50 px-2 py-1.5 text-[11px] leading-relaxed text-rose-700">
              {problem}
              <button type="button" onClick={() => apply(true)} className="mt-0.5 block font-semibold hover:underline">
                Use it anyway
              </button>
            </div>
          )}
          <div className="mt-2 flex gap-1.5">
            <button
              type="button"
              disabled={!href.trim() || checking}
              onClick={() => apply()}
              className="flex-1 rounded bg-indigo-600 py-1 text-[11px] pointer-coarse:py-2.5 pointer-coarse:text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-40"
            >
              {checking ? "Checking…" : existing ? "Update link" : "Make it a link"}
            </button>
            {existing && (
              <button
                type="button"
                onClick={() => {
                  onCommand({ type: "sb:cmd", cmd: "unlink" });
                  setShowLink(false);
                }}
                className="rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
              >
                Remove
              </button>
            )}
          </div>
        </div>
      )}

      {showColor && (
        <div className="mt-1 w-56 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
          <ColorPicker value={color} onChange={setColor} />
          <button
            type="button"
            disabled={nothingSelected}
            onClick={() => onCommand({ type: "sb:cmd", cmd: "color", value: color })}
            className="mt-1.5 w-full rounded bg-indigo-600 py-1 text-[11px] pointer-coarse:py-2.5 pointer-coarse:text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-40"
          >
            Apply to selected words
          </button>
        </div>
      )}
    </div>,
    document.body
  );
}

function ToolButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Tip label={label}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="h-7 w-7 rounded text-xs pointer-coarse:h-9 pointer-coarse:w-9 pointer-coarse:text-sm text-slate-700 transition hover:bg-slate-100 disabled:opacity-30"
      >
        {children}
      </button>
    </Tip>
  );
}
