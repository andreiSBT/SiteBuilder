"use client";

import { useState } from "react";
import { LANGUAGES } from "@/lib/site";
import { planCalled } from "@/lib/plans";
import { writePrefs, type Prefs } from "@/lib/prefs";
import { forgetToken, savedTokens } from "@/lib/tokens";
import type { Field, Site } from "@/lib/types";
import { FieldList } from "./Inspector";
import Modal from "./Modal";
import { usePrefs } from "./usePrefs";

/** Blank ones are worked out from the page. */
const SITE_FIELDS: Field[] = [
  { key: "title", label: "Name", type: "text" },
  { key: "description", label: "Describe the site in a sentence", type: "textarea" },
  { key: "shareImage", label: "Picture for shared links", type: "image" },
  { key: "icon", label: "Emoji for the browser tab (instead of your logo)", type: "text" },
  { key: "lang", label: "Language it's written in", type: "select", options: LANGUAGES },
];

/** Yes-or-no ones. The words say what being ticked does. */
const SITE_SWITCHES = [
  { key: "newTabs", label: "Open links to other sites in a new tab" },
  {
    key: "unlisted",
    label: "Ask search engines to leave it out",
    help: "Anyone with the link can still open it.",
  },
] as const;

const APP_FIELDS: Field[] = [
  {
    key: "look",
    label: "Appearance",
    type: "select",
    options: [
      { value: "auto", label: "Same as this computer" },
      { value: "light", label: "Light" },
      { value: "dark", label: "Dark" },
    ],
  },
  {
    key: "opens",
    label: "When I open Sitebuilder",
    type: "select",
    options: [
      { value: "home", label: "Show the home page" },
      { value: "last", label: "Go straight to my last site" },
    ],
  },
];

const APP_SWITCHES = [
  { key: "confirmDelete", label: "Ask before deleting a block" },
  { key: "askLinks", label: "Ask before opening a link that leaves my site" },
] as const;

const KEYS = [
  ["⌘Z", "Undo"],
  ["⌘Y", "Redo (⇧⌘Z works too)"],
  ["⌘S", "Save"],
  ["⌘C  ⌘X  ⌘V", "Copy, cut and paste a block, even into another site"],
  ["⌘V", "Paste a picture you copied from anywhere"],
  ["⌘D", "Duplicate the selected block"],
  ["⌫", "Delete the selected block"],
  ["Esc", "Stop typing, or let go of the selected block"],
  ["⌘B  ⌘I  ⌘U", "Bold, italic, underline"],
  ["⌘K", "Turn the selected words into a link"],
];

const HOST_NAMES = { vercel: "Vercel", github: "GitHub" };

type Tab = "site" | "app" | "keys";
const TAB_NAMES: Record<Tab, string> = { site: "This site", app: "App", keys: "Shortcuts" };

/** Everything that isn't about one block or how the site looks. */
export default function SettingsDialog({
  site,
  onChange,
  email,
  savedCount,
  onBackup,
  onRestore,
  onInstall,
  onAccount,
  onPlan,
  onClose,
}: {
  /** Left out on the home page, where no site is open. */
  site: Site | null;
  onChange: (patch: Partial<Site>) => void;
  /** Whoever is signed in. */
  email: string | null;
  savedCount: number;
  onBackup: () => void;
  onRestore: () => void;
  /** Not there once it's installed. */
  onInstall?: () => void;
  /** Shows the account, or offers to sign in. */
  onAccount: () => void;
  onPlan: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>(site ? "site" : "app");
  const [tokens, setTokens] = useState(savedTokens);
  const prefs = usePrefs();
  const tabs: Tab[] = site ? ["site", "app", "keys"] : ["app", "keys"];

  return (
    <Modal title="Settings" onClose={onClose}>
      <div className="px-5 pt-4">
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
          {tabs.map((key) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition ${
                tab === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
              }`}
            >
              {TAB_NAMES[key]}
            </button>
          ))}
        </div>
      </div>

      {tab === "site" && site && (
        <>
          <Part title="About it">
            <FieldList
              fields={SITE_FIELDS}
              values={site as unknown as Record<string, unknown>}
              onChange={(key, value) => onChange({ [key]: value })}
            />
            <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
              Search engines and chat apps show the description and picture. Leave them blank and
              they come from your first page.
            </p>
          </Part>
          <Part title="For visitors">
            <div className="flex flex-col gap-3">
              {site.pages.length > 1 && (
                <>
                  <Switch
                    label="Show a menu of the pages"
                    on={site.nav}
                    onChange={(nav) => onChange({ nav })}
                  />
                  {site.nav && (
                    <Switch
                      label="Keep the menu in view while scrolling"
                      on={!site.navScrolls}
                      onChange={(on) => onChange({ navScrolls: on ? undefined : true })}
                    />
                  )}
                </>
              )}
              {SITE_SWITCHES.map(({ key, ...words }) => (
                <Switch
                  key={key}
                  {...words}
                  on={!!site[key]}
                  onChange={(on) => onChange({ [key]: on || undefined })}
                />
              ))}
            </div>
          </Part>
        </>
      )}

      {tab === "app" && (
        <>
          <Part title="Saving">
            <Switch
              label="Auto-save"
              help={
                prefs.autosave
                  ? "Everything you change is saved as you work."
                  : "Your sites, and any page you've put online with Live, only change when you press Save or ⌘S. Unsaved changes are still there after a reload."
              }
              on={prefs.autosave}
              onChange={(autosave) => writePrefs({ autosave })}
            />
          </Part>
          <Part title="How it works">
            <FieldList
              fields={APP_FIELDS}
              values={prefs}
              onChange={(key, value) => writePrefs({ [key]: value } as Partial<Prefs>)}
            />
            <div className="mt-3.5 flex flex-col gap-3">
              {APP_SWITCHES.map(({ key, ...words }) => (
                <Switch
                  key={key}
                  {...words}
                  on={prefs[key]}
                  onChange={(on) => writePrefs({ [key]: on })}
                />
              ))}
            </div>
          </Part>

          <Part title="Plan">
            <Row
              words={`You have ${planCalled(prefs.plan).name}.${prefs.plan === "free" ? "" : " It's free for now."}`}
              button={prefs.plan === "free" ? "See the plans" : "Change"}
              onClick={onPlan}
            />
          </Part>

          <Part title="Account">
            <Row
              words={email ? `Signed in as ${email}` : "Not signed in. Your sites are kept in this browser."}
              button={email ? "Your account" : "Sign in"}
              onClick={onAccount}
            />
          </Part>

          {onInstall && (
            <Part title="App">
              <Row
                words="Give Sitebuilder an icon of its own, and open it without the browser around it."
                button="Install"
                onClick={onInstall}
              />
            </Part>
          )}

          <Part title="Backup">
            <div className="flex flex-col gap-2">
              <Row
                words={
                  savedCount === 0
                    ? "No saved sites to back up yet."
                    : `Download all ${savedCount} of your saved sites as one file.`
                }
                button="Download"
                disabled={savedCount === 0}
                onClick={onBackup}
              />
              <Row
                words="Put back the sites from a backup. Nothing here is replaced."
                button="Choose file…"
                onClick={onRestore}
              />
            </div>
          </Part>

          <Part title="Remembered tokens">
            {tokens.length === 0 ? (
              <p className="text-xs leading-relaxed text-slate-500">
                None. If you ask Publish to remember a Vercel or GitHub token, you can remove it
                here.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {tokens.map((host) => (
                  <Row
                    key={host}
                    words={`${HOST_NAMES[host]}, in this browser`}
                    button="Forget"
                    onClick={() => {
                      forgetToken(host);
                      setTokens(savedTokens());
                    }}
                  />
                ))}
              </div>
            )}
          </Part>
        </>
      )}

      {tab === "keys" && (
        <div className="px-5 py-4">
          <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2.5 text-xs">
            {KEYS.map(([keys, what]) => (
              <div key={what} className="contents">
                <dt className="whitespace-pre font-medium text-slate-900">{keys}</dt>
                <dd className="text-slate-500">{what}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-[11px] text-slate-400">On Windows and Linux, use Ctrl for ⌘.</p>
        </div>
      )}
    </Modal>
  );
}

function Switch({
  label,
  help,
  on,
  onChange,
}: {
  label: string;
  help?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-700">
      <input
        type="checkbox"
        autoComplete="off"
        checked={on}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 accent-indigo-600"
      />
      <span>
        {label}
        {help && <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-400">{help}</span>}
      </span>
    </label>
  );
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-slate-100 px-5 py-4 last:border-b-0">
      <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Row({
  words,
  button,
  disabled,
  onClick,
}: {
  words: string;
  button: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="min-w-0 break-words text-xs leading-relaxed text-slate-700">{words}</span>
      <button
        onClick={onClick}
        disabled={disabled}
        className="shrink-0 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
      >
        {button}
      </button>
    </div>
  );
}
