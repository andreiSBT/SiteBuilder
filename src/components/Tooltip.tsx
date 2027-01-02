"use client";

import {
  cloneElement,
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";

type Bubble = { label: string; rect: DOMRect };

type TipApi = {
  show: (label: string, rect: DOMRect) => void;
  hide: () => void;
};

const TooltipContext = createContext<TipApi>({ show: () => {}, hide: () => {} });

const DELAY = 400;
/** Between the bubble and its target, and between the bubble and the window's edge. */
const GAP = 8;

/**
 * Centred over the target, then pushed back inside the window. It has to be
 * measured to know: the palette sits against the left edge and its descriptions
 * are wider than its buttons, so centring alone cut their first words off.
 */
function place(el: HTMLDivElement | null, rect: DOMRect) {
  if (!el) return;
  const { offsetWidth: w, offsetHeight: h } = el;
  const middle = rect.left + rect.width / 2 - w / 2;
  el.style.left = `${Math.max(GAP, Math.min(middle, window.innerWidth - w - GAP))}px`;
  // Below the target when there isn't room above.
  const above = rect.top - GAP - h;
  el.style.top = `${above >= GAP ? above : rect.bottom + GAP}px`;
}

/**
 * One floating bubble for the whole app, replacing the browser's `title`
 * tooltips. Native ones can't be styled, take about a second to appear, and sit
 * outside the app's look entirely.
 *
 * It's positioned `fixed` from the target's rect rather than absolutely inside
 * it, so a tooltip in a scrolling sidebar isn't clipped by the sidebar.
 */
export function TooltipProvider({ children }: { children: ReactNode }) {
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const timer = useRef<number | null>(null);

  const clear = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const show = useCallback(
    (label: string, rect: DOMRect) => {
      clear();
      // A finger has nothing to hover with, so the bubble would only turn up
      // under it, after the press, and stay.
      if (!window.matchMedia("(hover: hover)").matches) return;
      timer.current = window.setTimeout(() => {
        setBubble({ label, rect });
      }, DELAY);
    },
    [clear]
  );

  const hide = useCallback(() => {
    clear();
    setBubble(null);
  }, [clear]);

  const api = useMemo(() => ({ show, hide }), [show, hide]);

  return (
    <TooltipContext.Provider value={api}>
      {children}
      {bubble && (
        <div
          ref={(el) => place(el, bubble.rect)}
          role="tooltip"
          className="pointer-events-none fixed left-0 top-0 z-[140] w-max max-w-[220px] rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium leading-snug text-white shadow-lg"
        >
          {bubble.label}
        </div>
      )}
    </TooltipContext.Provider>
  );
}

type TipChildProps = {
  onMouseEnter?: (e: React.MouseEvent<HTMLElement>) => void;
  onMouseLeave?: (e: React.MouseEvent<HTMLElement>) => void;
  onFocus?: (e: React.FocusEvent<HTMLElement>) => void;
  onBlur?: (e: React.FocusEvent<HTMLElement>) => void;
  onClick?: (e: React.MouseEvent<HTMLElement>) => void;
  "aria-label"?: string;
};

/**
 * Wraps a single element and gives it a tooltip. Handlers are added to the
 * child itself, so nothing extra appears in the layout.
 */
export function Tip({
  label,
  children,
}: {
  label: string;
  children: ReactElement<TipChildProps>;
}) {
  const { show, hide } = useContext(TooltipContext);
  const props = children.props;

  return cloneElement(children, {
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
      show(label, e.currentTarget.getBoundingClientRect());
      props.onMouseEnter?.(e);
    },
    onMouseLeave: (e: React.MouseEvent<HTMLElement>) => {
      hide();
      props.onMouseLeave?.(e);
    },
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      show(label, e.currentTarget.getBoundingClientRect());
      props.onFocus?.(e);
    },
    onBlur: (e: React.FocusEvent<HTMLElement>) => {
      hide();
      props.onBlur?.(e);
    },
    // Clicking usually means the thing moved or vanished; don't leave a bubble.
    onClick: (e: React.MouseEvent<HTMLElement>) => {
      hide();
      props.onClick?.(e);
    },
    // Icon-only buttons still need a name for screen readers.
    "aria-label": props["aria-label"] ?? label,
  });
}
