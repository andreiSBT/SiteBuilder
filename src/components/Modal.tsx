"use client";

import { createPortal } from "react-dom";

/** A window over the app. Under the dialogs (130), so one can ask about it. */
export default function Modal({
  title,
  onClose,
  wide,
  children,
}: {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  // Clipped, or whatever reaches the edge has square corners poking out of the round ones.
  return createPortal(
    <div
      className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-900/60 p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`flex max-h-[92dvh] sm:max-h-[85dvh] w-full flex-col overflow-hidden rounded-xl bg-white shadow-2xl ${wide ? "max-w-2xl" : "max-w-md"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <button
            onClick={onClose}
            className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 transition pointer-coarse:px-3.5 pointer-coarse:py-2 hover:bg-slate-50"
          >
            Close
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </div>,
    document.body
  );
}
