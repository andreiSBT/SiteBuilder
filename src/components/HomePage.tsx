"use client";

import { useMemo, useState } from "react";
import { TEMPLATES } from "@/lib/templates";
import { exportHtml } from "@/lib/render";
import { timeAgo, type SavedProject } from "@/lib/projects";
import type { PaidPlan } from "@/lib/plans";
import type { Site } from "@/lib/types";
import BlockyStarter from "./BlockyStarter";
import Logo from "./Logo";
import Pricing from "./Pricing";
import Thumbnail from "./Thumbnail";
import { Tip } from "./Tooltip";

/** The templates worth showing off at the top, each a different sort of site. */
const SHOWN = ["stay", "restaurant", "portfolio", "event", "practice"];

const FACTS = [
  ["Type straight on the page", "Click any words and change them. What you see is the site itself, not a form about it."],
  ["Online in one press", "Publish gives you a short address, and the page follows your edits from then on."],
  ["Yours to keep", "Download the whole site as one web page file. It opens anywhere, and opens here again."],
  ["A form that reaches you", "Add a contact form and what people send turns up under Messages. This one needs an account."],
  ["Hard to break", "Undo goes back a hundred steps, and a site keeps saving itself as you work."],
  ["No account to start", "Sites are kept in this browser. Sign in when you want them on another computer too."],
];

type Props = {
  saved: SavedProject[];
  /** What's open in the editor, if anything is. */
  current: { site: Site; projectId: string | null } | null;
  onContinue: () => void;
  onPickTemplate: (site: Site) => void;
  onOpenSaved: (project: SavedProject) => void;
  onDeleteSaved: (project: SavedProject) => void;
  onDuplicateSaved: (project: SavedProject) => void;
  /** How many deleted ones could still be got back. */
  deleted: number;
  onDeleted: () => void;
  onOpenFile: () => void;
  onSettings: () => void;
  onGetPlan: (plan: PaidPlan, yearly: boolean) => void;
  /** Not there once it's installed. */
  onInstall?: () => void;
  /** Left out until we know whether anyone is signed in. */
  account: {
    user: { email: string } | null;
    onSignIn: () => void;
    onShow: () => void;
    unread: number;
    onMessages: () => void;
  } | null;
};

const show = (id: string) =>
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
const showTemplates = () => show("templates");

/** The front door: what this is, your sites, and somewhere to start. */
export default function HomePage({
  saved,
  current,
  onContinue,
  onPickTemplate,
  onOpenSaved,
  onDeleteSaved,
  onDuplicateSaved,
  deleted,
  onDeleted,
  onOpenFile,
  onSettings,
  onGetPlan,
  onInstall,
  account,
}: Props) {
  const unsaved = current && !current.projectId ? current.site : null;
  const count = saved.length + (unsaved ? 1 : 0);

  return (
    <div className="sb-home min-h-screen bg-white text-slate-900">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-1 px-5">
          <span className="mr-auto flex items-center gap-2.5 text-base font-semibold">
            <Logo size={28} />
            Sitebuilder
          </span>
          {account?.user && (
            <HeaderLink onClick={account.onMessages}>
              Messages
              <UnreadBadge count={account.unread} />
            </HeaderLink>
          )}
          {/* No room for it on a phone, where it's a flick down the page anyway. */}
          <span className="hidden sm:block">
            <HeaderLink onClick={() => show("pricing")}>Pricing</HeaderLink>
          </span>
          <HeaderLink onClick={onSettings}>Settings</HeaderLink>
          {account && (
            <HeaderLink onClick={account.user ? account.onShow : account.onSignIn}>
              {account.user ? "Account" : "Sign in"}
            </HeaderLink>
          )}
        </div>
      </header>

      <main>
        <section className="sb-own-palette overflow-hidden bg-indigo-600 text-white">
          <div className="mx-auto grid max-w-6xl items-end gap-x-14 gap-y-10 px-5 pt-14 lg:grid-cols-[5fr_6fr] lg:pt-20">
            <div className="self-center lg:pb-20">
              <h1 className="text-balance text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl">
                Build a website by stacking blocks
              </h1>
              <p className="mt-5 max-w-md text-[17px] leading-relaxed text-indigo-100">
                Start from a template, type straight onto the page, and put it online when it
                looks right. It&apos;s free, and there&apos;s no code to write.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <button
                  onClick={current ? onContinue : showTemplates}
                  className="max-w-full truncate rounded-lg bg-white px-5 py-3 text-[15px] font-semibold text-indigo-700 transition hover:bg-indigo-50"
                >
                  {current ? `Carry on with ${current.site.title}` : "Start a website"}
                </button>
                <button
                  onClick={current ? () => onPickTemplate(BLANK.build()) : onOpenFile}
                  className="rounded-lg border border-indigo-300 px-5 py-3 text-[15px] font-semibold text-white transition hover:bg-indigo-700"
                >
                  {current ? "Start a new one" : "Open a file"}
                </button>
              </div>
            </div>
            <Showcase onPick={onPickTemplate} />
          </div>
        </section>

        {(count > 0 || deleted > 0) && (
          <section className="mx-auto max-w-6xl px-5 pt-14">
            <div className="mb-5 flex items-baseline justify-between gap-4">
              <h2 className="text-2xl font-bold tracking-tight">Your sites</h2>
              <div className="flex gap-6 text-sm font-medium text-indigo-700">
                {deleted > 0 && (
                  <button onClick={onDeleted} className="hover:underline">
                    Deleted ({deleted})
                  </button>
                )}
                <button onClick={onOpenFile} className="hover:underline">
                  Open a file
                </button>
              </div>
            </div>
            {count === 0 && <p className="text-[15px] text-slate-500">You have no sites right now.</p>}
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {unsaved && (
                <SiteCard
                  site={unsaved}
                  title={unsaved.title}
                  subtitle="Open now, and not saved yet"
                  onClick={onContinue}
                />
              )}
              {saved.map((project) => (
                <SiteCard
                  key={project.id}
                  site={project.site}
                  title={project.name}
                  subtitle={`${pageSummary(project.site)} · ${
                    project.team?.owner
                      ? `${project.team.owner}'s site`
                      : project.team
                        ? `${project.team.people} people`
                        : `saved ${timeAgo(project.updatedAt)}`
                  }`}
                  // The one that's open already keeps its undo history.
                  onClick={() =>
                    project.id === current?.projectId ? onContinue() : onOpenSaved(project)
                  }
                  actions={
                    <>
                      <CardAction title="Make a copy" onClick={() => onDuplicateSaved(project)}>
                        ⧉
                      </CardAction>
                      <CardAction danger title={project.team?.owner ? "Stop working on it" : "Delete"} onClick={() => onDeleteSaved(project)}>
                        ✕
                      </CardAction>
                    </>
                  }
                />
              ))}
            </div>
          </section>
        )}

        <section id="templates" className="mx-auto max-w-6xl scroll-mt-14 px-5 py-14">
          <BlockyStarter onWritten={onPickTemplate} />
          <h2 className="mt-14 text-2xl font-bold tracking-tight">Or pick a template</h2>
          <p className="mb-5 mt-1 text-[15px] text-slate-500">
            Each one is a finished site. Change the words and it&apos;s yours.
          </p>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {EXAMPLES.map(({ template, site }) => (
              <SiteCard
                key={template.id}
                site={site}
                title={template.name}
                subtitle={template.tagline}
                onClick={() => onPickTemplate(template.build())}
              />
            ))}
          </div>
        </section>

        <section className="border-t border-slate-200 bg-slate-50">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <h2 className="text-2xl font-bold tracking-tight">What you get</h2>
            <dl className="mt-8 grid gap-x-12 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
              {FACTS.map(([what, why]) => (
                <div key={what}>
                  <dt className="text-base font-semibold">{what}</dt>
                  <dd className="mt-1.5 text-[15px] leading-relaxed text-slate-600">{why}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <Pricing onStart={showTemplates} onGet={onGetPlan} />
      </main>

      <footer className="border-t border-slate-200">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-7 text-sm text-slate-500">
          <span className="flex items-center gap-4">
            Sitebuilder
            {onInstall && (
              <button onClick={onInstall} className="font-medium text-indigo-700 hover:underline">
                Install the app
              </button>
            )}
          </span>
          <span>Every site pictured here is a real one, drawn by the same code that exports it.</span>
        </div>
      </footer>
    </div>
  );
}

/** What "Start a new one" starts. */
const BLANK = TEMPLATES.find((template) => template.id === "blank")!;

/** Built once: the ids inside are random, and nothing here is edited. */
const EXAMPLES = TEMPLATES.map((template) => ({ template, site: template.build() }));

const shown = SHOWN.flatMap((id) => EXAMPLES.filter(({ template }) => template.id === id)).map((example) => ({
  ...example,
  srcDoc: exportHtml(example.site, { interactive: false }),
}));

/** A real site in a window, and a few others to swap it for. */
function Showcase({ onPick }: { onPick: (site: Site) => void }) {
  const [at, setAt] = useState(0);
  const { template, site, srcDoc } = shown[at];

  return (
    <div className="min-w-0">
      <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Show an example">
        {shown.map((example, i) => (
          <button
            key={example.template.id}
            onClick={() => setAt(i)}
            aria-pressed={i === at}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
              i === at ? "bg-white text-indigo-700" : "text-indigo-100 hover:bg-indigo-700"
            }`}
          >
            {example.template.name}
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-t-xl bg-white shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-2.5">
          <span className="min-w-0 flex-1 truncate text-sm text-slate-600">{site.title}</span>
          <button
            onClick={() => onPick(template.build())}
            className="shrink-0 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
          >
            Use this one
          </button>
        </div>
        <div className="relative h-64 overflow-hidden sm:h-80 lg:h-[25rem]">
          <Thumbnail srcDoc={srcDoc} title={`${template.name} example`} />
        </div>
      </div>
    </div>
  );
}

function HeaderLink({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="whitespace-nowrap rounded-md px-2 py-2 text-sm font-medium sm:px-3 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
    >
      {children}
    </button>
  );
}

/** How many messages nobody has read yet. */
export function UnreadBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="ml-1.5 rounded-full bg-indigo-600 px-1.5 py-px text-[10px] font-semibold text-white">
      {count}
    </span>
  );
}

function pageSummary(site: Site): string {
  const n = site.pages.length;
  return `${n} page${n === 1 ? "" : "s"}`;
}

function SiteCard({
  site,
  title,
  subtitle,
  onClick,
  actions,
}: {
  site: Site;
  title: string;
  subtitle: string;
  onClick: () => void;
  actions?: React.ReactNode;
}) {
  const srcDoc = useMemo(() => exportHtml(site, { interactive: false }), [site]);
  const isEmpty = site.pages.every((pg) => pg.blocks.length === 0);

  return (
    <div className="group relative flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition hover:border-indigo-500">
      <button onClick={onClick} className="flex flex-1 flex-col text-left focus:outline-none">
        <div className="relative h-52 w-full overflow-hidden border-b border-slate-100 bg-slate-50">
          {isEmpty ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-slate-300">
              <span className="text-4xl font-light">+</span>
              <span className="text-xs font-medium text-slate-400">Empty page</span>
            </div>
          ) : (
            <Thumbnail srcDoc={srcDoc} title={`${title} preview`} />
          )}
        </div>
        <div className="p-3.5">
          <h3 className="text-[15px] font-semibold text-slate-900">{title}</h3>
          <p className="mt-0.5 text-[13px] leading-relaxed text-slate-500">{subtitle}</p>
        </div>
      </button>

      {actions && (
        <div className="absolute right-2 top-2 hidden gap-1 rounded-md bg-white/90 p-1 shadow-sm backdrop-blur group-focus-within:flex group-hover:flex pointer-coarse:flex">
          {actions}
        </div>
      )}
    </div>
  );
}

function CardAction({
  children,
  onClick,
  title,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
  danger?: boolean;
}) {
  return (
    <Tip label={title}>
      <button
        onClick={onClick}
        className={`grid h-6 w-6 place-items-center rounded text-xs transition pointer-coarse:h-9 pointer-coarse:w-9 pointer-coarse:text-base ${
          danger ? "text-rose-500 hover:bg-rose-50" : "text-slate-600 hover:bg-slate-100"
        }`}
      >
        {children}
      </button>
    </Tip>
  );
}
