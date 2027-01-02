"use client";

import { onApple } from "@/lib/install";
import Modal from "./Modal";

/** How to install it where a button can't: an iPhone, or a browser that keeps it in a menu. */
export default function InstallDialog({
  signedIn,
  savedCount,
  onClose,
}: {
  signedIn: boolean;
  savedCount: number;
  onClose: () => void;
}) {
  const apple = onApple();
  const steps = apple
    ? [
        "Press the Share button, the square with an arrow coming out of the top. It may be behind the ⋯ button.",
        "Choose “Add to Home Screen”. You may have to scroll to it.",
        "Press Add.",
      ]
    : [
        "Open your browser's own menu.",
        "Choose “Install app” or “Add to Home screen”. In Safari on a Mac it's File, then “Add to Dock”.",
        "If it isn't there, open this page in Chrome or Edge, which can both do it.",
      ];
  return (
    <Modal title="Install the app" onClose={onClose}>
      <div className="px-5 py-5 text-sm leading-relaxed text-slate-700">
        <p>Sitebuilder gets an icon of its own, and opens without the browser around it.</p>
        <ol className="mt-4 flex list-decimal flex-col gap-2.5 pl-5">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        {/* An installed app on an iPhone has storage of its own, and starts with none of Safari's. */}
        {apple && savedCount > 0 && (
          <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-900">
            {signedIn
              ? "The app starts out empty on an iPhone or iPad. Sign in there and your sites come back."
              : "The app starts out empty on an iPhone or iPad. To bring your sites, download a backup in Settings first, then put it back in the app."}
          </p>
        )}
      </div>
    </Modal>
  );
}
