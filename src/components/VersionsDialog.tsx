"use client";

import { useEffect, useMemo, useState } from "react";
import { versionsOf, type Version } from "@/lib/kept";
import { exportHtml } from "@/lib/render";
import type { Site } from "@/lib/types";
import Modal from "./Modal";
import ModalWords from "./ModalWords";
import Thumbnail from "./Thumbnail";

const timeOf = (at: number) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

function dayName(at: number): string {
  const day = new Date(at);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (day.toDateString() === today.toDateString()) return "Today";
  if (day.toDateString() === yesterday.toDateString()) return "Yesterday";
  return day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

const counted = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

/** Links would open inside the little picture. It still scrolls. */
const LOOK_ONLY = "<style>a,button,input,textarea,summary,video,iframe{pointer-events:none}</style></head>";

/** What the open site looked like before, and a way back to it. */
export default function VersionsDialog({
  projectId,
  startSlug,
  hasPlan,
  onGetPlan,
  onSave,
  onRestore,
  onClose,
}: {
  projectId: string | null;
  /** The page being worked on, which is the one worth comparing. */
  startSlug?: string;
  hasPlan: boolean;
  onGetPlan: () => void;
  onSave: () => void;
  onRestore: (site: Site) => void;
  onClose: () => void;
}) {
  let inside;
  if (!hasPlan) {
    inside = (
      <ModalWords
        title="Go back to how it was"
        text="Older versions of your site are kept for 30 days, to look at and go back to. It's part of Plus, which is free for now."
        button="Get Plus"
        onClick={onGetPlan}
      />
    );
  } else if (!projectId) {
    inside = (
      <ModalWords
        title="It isn't saved yet"
        text="Older versions are kept for saved sites. Save this one, and they start from here."
        button="Save"
        onClick={onSave}
      />
    );
  } else {
    inside = <Versions key={projectId} projectId={projectId} startSlug={startSlug} onRestore={onRestore} />;
  }
  return (
    <Modal title="Older versions" wide onClose={onClose}>
      {inside}
    </Modal>
  );
}

function Versions({
  projectId,
  startSlug,
  onRestore,
}: {
  projectId: string;
  startSlug?: string;
  onRestore: (site: Site) => void;
}) {
  const [versions, setVersions] = useState<Version[] | "failed" | null>(null);
  const [picked, setPicked] = useState<number | null>(null);

  useEffect(() => {
    let gone = false;
    versionsOf(projectId).then(
      (found) => {
        if (!gone) setVersions(found);
      },
      () => {
        if (!gone) setVersions("failed");
      }
    );
    return () => {
      gone = true;
    };
  }, [projectId]);

  const shown = Array.isArray(versions) ? (versions.find(({ key }) => key === picked) ?? versions[0]) : undefined;
  const srcDoc = useMemo(
    () => shown && exportHtml(shown.site, { interactive: false, start: startSlug }).replace("</head>", () => LOOK_ONLY),
    [shown, startSlug]
  );

  if (versions === "failed") {
    return (
      <ModalWords
        title="Older versions can't be kept here"
        text="This browser doesn't let the app store them. A private window does that, and so do some privacy settings."
      />
    );
  }
  if (!versions) return <p className="px-6 py-20 text-center text-[13px] text-slate-500">Looking…</p>;
  if (!shown || !srcDoc) {
    return (
      <ModalWords
        title="Nothing to go back to yet"
        text="A version is kept every ten minutes or so while you work, and each time you open the site."
      />
    );
  }

  return (
    <div className="flex flex-col sm:h-[30rem] sm:flex-row">
      <ul
        aria-label="Versions"
        className="max-h-40 shrink-0 overflow-y-auto border-b border-slate-100 p-2 sm:max-h-none sm:w-44 sm:border-b-0 sm:border-r"
      >
        {versions.map(({ key, at, site }, i) => {
          const newDay = i === 0 || dayName(versions[i - 1].at) !== dayName(at);
          return (
            <li key={key}>
              {newDay && <p className="px-2.5 pb-1 pt-2.5 text-xs font-semibold text-slate-500">{dayName(at)}</p>}
              <button
                onClick={() => setPicked(key)}
                aria-pressed={key === shown.key}
                className={`w-full rounded-md px-2.5 py-1.5 text-left transition ${
                  key === shown.key ? "bg-indigo-50 text-indigo-900" : "text-slate-900 hover:bg-slate-50"
                }`}
              >
                <span className="block text-[13px] font-medium">{timeOf(at)}</span>
                <span className="block text-xs text-slate-500">
                  {counted(site.pages.length, "page")},{" "}
                  {counted(site.pages.reduce((n, page) => n + page.blocks.length, 0), "block")}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="relative h-72 bg-slate-50 sm:h-auto sm:flex-1">
          <Thumbnail key={shown.key} srcDoc={srcDoc} title={`The site on ${dayName(shown.at)} at ${timeOf(shown.at)}`} scrolls />
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-slate-100 px-4 py-3">
          <p className="text-xs leading-relaxed text-slate-500">
            How it is now is kept too, so you can change your mind. A published page follows.
          </p>
          <button
            onClick={() => onRestore(shown.site)}
            className="shrink-0 rounded-md bg-indigo-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-indigo-700"
          >
            Go back to this
          </button>
        </div>
      </div>
    </div>
  );
}
