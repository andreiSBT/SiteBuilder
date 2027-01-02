"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BLOCKS, BLOCK_ORDER, FONT_OPTIONS, applyBox, applySize, blockDef, newBlock } from "@/lib/blocks";
import { LOGO_HEIGHT, exportHtml, nightOf, previewHtml } from "@/lib/render";
import { pageTouched } from "@/lib/history";
import { recallKey, updateLiveSite } from "@/lib/liveClient";
import { addressOf, noLongerAt, publishedTo } from "@/lib/published";
import { richToText, sanitizeRich } from "@/lib/sanitize";
import { aboveFooter, emptySite, migrate, newId, newPage, projectFromHtml, reachesOwner, showsComments } from "@/lib/site";
import type { Block, BlockType, Field, Page, Site } from "@/lib/types";
import {
  borrowsInbox,
  copyOf,
  deleteProject,
  getProject,
  duplicateProject,
  listProjects,
  notAnother,
  sameSite,
  saveProject,
  type SavedProject,
} from "@/lib/projects";
import { useDialog, useDialogOpen } from "./Dialogs";
import {
  bringBack,
  forgetDeleted,
  forgetKept,
  keepVersion,
  listDeleted,
  putAside,
  tidyKept,
  type Deleted,
} from "@/lib/kept";
import { isBackup, makeBackup, restoreBackup } from "@/lib/backup";
import { EDIT_HASH, SITE_KEY, readPrefs } from "@/lib/prefs";
import { useHistory } from "./useHistory";
import { useLook, usePrefs } from "./usePrefs";
import { useAccount } from "./useAccount";
import { useInbox } from "./useInbox";
import { deleteFromCloud, forgetAccount, outliveAccount, type SyncChange } from "@/lib/cloudSync";
import AccountDialog from "./AccountDialog";
import BlockyChat from "./BlockyChat";
import BlockyFace from "./BlockyFace";
import FormatBar, { type Command, type SelectionState } from "./FormatBar";
import HomePage from "./HomePage";
import InboxDialog from "./InboxDialog";
import InstallDialog from "./InstallDialog";
import { useInstall } from "./useInstall";
import Logo from "./Logo";
import Menu from "./Menu";
import { PreviewFrame, type PreviewDoc } from "./PreviewFrame";
import {
  FieldList,
  GoToPageContext,
  InlineSyncContext,
  PagesContext,
  SetLinkContext,
  ThemeContext,
} from "./Inspector";
import { Tip } from "./Tooltip";
import { externalLinkPrompt, isOpenable } from "./LinkPrompt";
import PreviewOverlay from "./PreviewOverlay";
import RateDialog, { type Rating } from "./RateDialog";
import PublishDialog from "./PublishDialog";
import SettingsDialog from "./SettingsDialog";
import PlanDialog from "./PlanDialog";
import VisitorsDialog from "./VisitorsDialog";
import VersionsDialog from "./VersionsDialog";
import DeletedDialog from "./DeletedDialog";
import ShareDialog from "./ShareDialog";
import InviteDialog from "./InviteDialog";
import { forgetInvite, takeInvite } from "@/lib/shareClient";
import { mergeWhole } from "@/lib/merge";
import { renamePage, withoutPage } from "@/lib/pages";
import type { Window } from "@/lib/blockyKnows";
import { copyText } from "@/lib/clipboard";
import { keepPicture, pictureIn, readClipboard, type Pasted, type Picture } from "@/lib/pastedPicture";
import type { PaidPlan } from "@/lib/plans";

const STORAGE_KEY = SITE_KEY;
const CURRENT_KEY = "sitebuilder:current-project:v1";
/** Set while the open site is a template nobody has changed yet. */
const UNTOUCHED_KEY = "sitebuilder:untouched:v1";
/** The last block copied. Kept here so it can be pasted into another site. */
const COPIED_KEY = "sitebuilder:copied-block:v1";

const LOGO_FIELD: Field[] = [{ key: "logo", label: "Your logo", type: "image" }];
const LOGO_SIZE: Field[] = [
  { key: "logoHeight", label: "Logo height", type: "number", min: 20, max: 120, step: 2 },
];

const NIGHT_FIELD: Field[] = [
  {
    key: "night",
    label: "Dark mode",
    type: "select",
    options: [
      { value: "", label: "Off" },
      { value: "button", label: "A button for visitors to switch" },
      { value: "auto", label: "When the visitor's device is dark" },
      { value: "always", label: "Always dark" },
    ],
  },
];
const NIGHT_HELP = {
  button: "Starts the way the visitor's device is set. Try the button in Preview.",
  auto: "Preview shows it, if your own device is dark.",
  always: "Your own background and text colours are kept for when you turn this off.",
};

const THEME_FIELDS: Field[] = [
  { key: "accent", label: "Accent colour", type: "color" },
  { key: "bg", label: "Page background", type: "color" },
  { key: "text", label: "Text colour", type: "color" },
  { key: "muted", label: "Muted text", type: "color" },
  { key: "font", label: "Font for the whole site", type: "select", options: FONT_OPTIONS },
  {
    key: "headingFont",
    label: "Font for headings",
    type: "select",
    options: [{ value: "", label: "Same as the rest" }, ...FONT_OPTIONS],
  },
  { key: "maxWidth", label: "Content width", type: "number", min: 520, max: 1100, step: 20 },
  { key: "radius", label: "Corner roundness", type: "number", min: 0, max: 28, step: 2 },
  { key: "spacing", label: "Air around each block", type: "number", min: 8, max: 80, step: 2 },
  { key: "lineHeight", label: "Line spacing (%)", type: "number", min: 110, max: 220, step: 5 },
];

/** Write a value at "heading" or "items.0.title" without mutating anything. */
function setByPath(props: Block["props"], path: string, value: unknown): Block["props"] {
  const parts = path.split(".");
  if (parts.length === 1) return { ...props, [parts[0]]: value };

  const [key, index, field] = parts;
  const list = Array.isArray(props[key]) ? [...(props[key] as Record<string, unknown>[])] : [];
  const at = Number(index);
  if (!Number.isInteger(at) || !list[at]) return props;
  list[at] = { ...list[at], [field]: value };
  return { ...props, [key]: list };
}

/** The pictures new blocks come with. */
const STAND_INS = [BLOCKS.image.defaults().src, BLOCKS.split.defaults().src];

export default function Editor() {
  const { site, setSite, followSite, openSite, opened, undoTo, redoTo, stepBack, stepForward } = useHistory(emptySite);
  const [activePageId, setActivePageId] = useState<string>("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const showWhenDrawn = useRef<string | null>(null);
  const [tab, setTab] = useState<"block" | "theme" | "blocky">("block");
  /**
   * Which panel is up when there's only room for one. Wide screens have them all
   * open all the time and never look at this. "side" is whichever `tab` says.
   */
  const [sheet, setSheet] = useState<"pages" | "add" | "side" | null>(null);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [loaded, setLoaded] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [pageDragIndex, setPageDragIndex] = useState<number | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  // The home page is what the server sends, so it's there before any of this runs.
  const [showStart, setShowStart] = useState(true);
  const [isFirstRun, setIsFirstRun] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [showPublish, setShowPublish] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  /** The plan being looked at, while that window is open. */
  const [getting, setGetting] = useState<{ plan: PaidPlan; yearly?: boolean } | null>(null);
  const [showInbox, setShowInbox] = useState(false);
  /** A star pressed on the page, waiting to be sent. */
  const [rating, setRating] = useState<Rating | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showVisitors, setShowVisitors] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [showDeleted, setShowDeleted] = useState(false);
  const { canInstall, askInstall, showInstall, hideInstall } = useInstall();
  /** Letting people in on the open site, or giving it away. */
  const [sharing, setSharing] = useState<"join" | "hand" | null>(null);
  /** The link somebody arrived with. */
  const [invite, setInvite] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<Deleted[]>([]);
  const prefs = usePrefs();
  const night = site.night === true ? "auto" : site.night;
  useLook(prefs.look);
  /**
   * The site exactly as it was when it didn't need keeping: a template just
   * opened, or one just deleted. Any change makes a new object, so the moment
   * it isn't this one any more, there's something worth saving.
   */
  const untouched = useRef<Site | null>(null);
  const leaveUnsaved = (site: Site | null) => {
    untouched.current = site;
    if (site) localStorage.setItem(UNTOUCHED_KEY, "1");
    else localStorage.removeItem(UNTOUCHED_KEY);
  };
  const [externalHref, setExternalHref] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [liveStatus, setLiveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  // What the last check found, and which address it was for — so "checking" can
  // be worked out rather than set, and a stale answer can't be shown for a new
  // address.
  const [checked, setChecked] = useState<{ url: string; online: boolean } | null>(null);
  const [liveVersion, setLiveVersion] = useState(0);

  const { live, main: liveAddress } = addressOf(site);
  const [saved, setSaved] = useState<SavedProject[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saved" | "error">("idle");
  /** With auto-save off: the open site isn't what's in the saved list any more. */
  const changed = useMemo(() => {
    if (prefs.autosave || !projectId) return false;
    const kept = saved.find((p) => p.id === projectId)?.site;
    // Where it's published and where its form goes are kept without asking.
    return !kept || !sameSite({ ...kept, published: site.published, inbox: site.inbox }, site);
  }, [prefs.autosave, projectId, saved, site]);
  const fileInput = useRef<HTMLInputElement>(null);
  const previewFrame = useRef<HTMLIFrameElement>(null);
  const dialog = useDialog();
  const [selection, setSelection] = useState<SelectionState | null>(null);
  // Typing in the preview must not rebuild the document under the caret.
  const skipPreviewRebuild = useRef(false);
  /**
   * Where the preview is scrolled to, and which page that was. The frame tells
   * us, because a sandboxed frame's scroll position can't be read from here.
   */
  const frameScroll = useRef(0);
  const scrolledPage = useRef<string | null>(null);
  // True while a field inside the frame holds the caret. Counting renders to
  // skip "just one" rebuild was too delicate — a rebuild slipped through under
  // fast typing and swallowed the rest of the word. This can't slip.
  const editingInFrame = useRef(false);
  const rebuildWhenDone = useRef(false);
  const [rebuildTick, setRebuildTick] = useState(0);
  const [previewDoc, setPreviewDoc] = useState<PreviewDoc | null>(null);
  const builds = useRef(0);
  // A block type on its way from the palette onto the page.
  const paletteDrag = useRef<{
    type: BlockType;
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const [dragGhost, setDragGhost] = useState<{ type: BlockType; x: number; y: number } | null>(null);
  // Where the blocks are inside the frame, asked for when a palette drag starts.
  const frameBlocks = useRef<{ id: string; top: number; bottom: number }[]>([]);
  const dropSlot = useRef<number | null>(null);
  // A ref as well as state: the rebuild effect needs to read this without being
  // re-created, and the toolbar needs to re-render when it changes.
  const dragInFrame = useRef(false);
  const [draggingInFrame, setDraggingInFrame] = useState(false);
  const dialogOpen = useDialogOpen();
  const [addingPicture, setAddingPicture] = useState(false);

  // Restore the last session, if there is one. localStorage doesn't exist while
  // this renders on the server, so it can't be read in a state initialiser.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInvite(takeInvite());
    setSaved(listProjects());
    setProjectId(localStorage.getItem(CURRENT_KEY));
    let restored = false;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const site = migrate(JSON.parse(saved));
        if (localStorage.getItem(UNTOUCHED_KEY)) untouched.current = site;
        openSite(site);
        restored = true;
      }
    } catch {
      // A corrupted save shouldn't stop the editor from opening.
    }
    // Nothing to come back to? Then the home page, whatever the address says.
    if (!restored) setIsFirstRun(true);
    else if (window.location.hash === EDIT_HASH || readPrefs().opens === "last") {
      setShowStart(false);
    }
    setLoaded(true);
  }, [openSite]);

  // The editor has an address of its own, so Back leaves it for the home page
  // rather than for whatever came before Sitebuilder.
  useEffect(() => {
    if (!loaded) return;
    delete document.documentElement.dataset.at;
    const { hash, pathname, search } = window.location;
    if (showStart === (hash !== EDIT_HASH)) return;
    window.history.pushState(null, "", pathname + search + (showStart ? "" : EDIT_HASH));
    window.scrollTo(0, 0);
  }, [loaded, showStart]);

  useEffect(() => {
    const onMove = () => {
      setInvite(takeInvite());
      setSaved(listProjects());
      setShowStart(isFirstRun || window.location.hash !== EDIT_HASH);
    };
    window.addEventListener("popstate", onMove);
    return () => window.removeEventListener("popstate", onMove);
  }, [isFirstRun]);

  // Keeping what's on screen. The browser always has it, so a reload loses
  // nothing; whether the saved copy follows along is up to the setting.
  useEffect(() => {
    if (!loaded || isFirstRun) return;
    if (untouched.current && untouched.current !== site) leaveUnsaved(null);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(site));
      if (!projectId) return;
      // Asked for afresh: the first render hasn't seen the setting yet, and
      // would save the very changes somebody chose to hold back.
      if (readPrefs().autosave) {
        saveProject(site, site.title, projectId);
        return;
      }
      // Publishing isn't an edit. Lose where a page went and there's no
      // changing it or taking it down.
      const kept = getProject(projectId);
      const { published, inbox } = site;
      if (kept) saveProject({ ...kept.site, published, inbox }, kept.name, projectId);
    } catch {
      // Out of quota — not worth interrupting the user over.
    }
  }, [site, loaded, isFirstRun, projectId, prefs.autosave]);

  /** Several people work on the open site, and whose it is if it's not this person's. */
  const team = (projectId && saved.find((p) => p.id === projectId)?.team) || null;
  const owner = team?.owner ?? null;

  // ---- how it used to look ----

  /** Which site was last kept on being opened. */
  const openedProject = useRef<string | null>(null);
  useEffect(() => {
    // With auto-save off, what isn't saved isn't a version of it.
    if (!loaded || isFirstRun || !projectId || changed) return;
    if (openedProject.current !== projectId) {
      // As it was found, before anything is done to it.
      openedProject.current = projectId;
      keepVersion(projectId, site, true);
      return;
    }
    const timer = window.setTimeout(() => keepVersion(projectId, site), 2000);
    return () => window.clearTimeout(timer);
  }, [site, projectId, loaded, isFirstRun, changed]);

  const refreshDeleted = useCallback(async () => setDeleted(await listDeleted()), []);
  useEffect(() => {
    tidyKept().then(refreshDeleted);
  }, [refreshDeleted]);

  const goBackTo = async (version: Site) => {
    if (projectId) await keepVersion(projectId, site, true);
    // As with undo: whatever holds the caret would keep its own words.
    editingInFrame.current = false;
    rebuildWhenDone.current = false;
    skipPreviewRebuild.current = false;
    // The link and the inbox are the site's own, however it looks.
    setSite((s) => ({ ...version, published: s.published, inbox: s.inbox }));
    setSelectedId(null);
    setShowVersions(false);
  };

  // ---- the account ----

  /** Something happened to a saved site while syncing. Is it the one open? */
  const onSynced = useCallback(
    (change: SyncChange) => {
      if (change.what === "handed") {
        dialog.alert({
          title: `"${change.name}" has been handed over`,
          message: "It's in their account now, with its link and its messages.",
        });
        if (change.id !== projectId) return;
        // It stays on screen, as a site that has nothing to do with theirs.
        const mine = { ...site, published: undefined, inbox: undefined };
        leaveUnsaved(mine);
        openSite(mine);
        setProjectId(null);
        localStorage.removeItem(CURRENT_KEY);
        setSharing(null);
        setShowPublish(false);
        return;
      }
      if (change.id !== projectId) return;
      if (change.what === "moved") {
        // Changed here and somewhere else. What's on screen is this browser's
        // version, so follow it to where it went.
        const moved = getProject(change.to)?.site;
        if (moved) openSite(changed ? { ...site, title: moved.title, published: undefined, inbox: undefined } : moved);
        setProjectId(change.to);
        localStorage.setItem(CURRENT_KEY, change.to);
      } else if (change.what === "removed") {
        // Deleted from another computer. It stays on screen, just not saved.
        if (owner) {
          // Or taken off somebody else's, and then it isn't this person's to keep.
          dialog.alert({
            title: `You're not on "${site.title}" any more`,
            message: `${owner} took you off it, or deleted it.`,
          });
          setShowStart(true);
        }
        const left = owner ? emptySite() : site;
        if (owner) openSite(left);
        leaveUnsaved(changed && !owner ? null : left);
        setProjectId(null);
        localStorage.removeItem(CURRENT_KEY);
      } else {
        const fresh = getProject(change.id);
        // Opening it again loses the caret and the undo history, so not for nothing.
        if (!fresh || sameSite(fresh.site, site)) return;
        if (fresh.team) {
          keepVersion(change.id, site, true);
          // With auto-save off, what's on screen has changes the saved one never saw.
          const was = saved.find((p) => p.id === change.id)?.site;
          return followSite(changed && was ? mergeWhole(was, fresh.site, site) : fresh.site);
        }
        if (!changed) {
          keepVersion(change.id, site, true);
          return openSite(fresh.site);
        }
        // Newer in the account, with changes here that were never saved. Those
        // carry on as a site of their own, so saving can't undo the other one.
        openSite({ ...site, title: `${site.title} (from this browser)`, published: undefined, inbox: undefined });
        setProjectId(null);
        localStorage.removeItem(CURRENT_KEY);
      }
    },
    [projectId, openSite, followSite, site, changed, owner, saved, dialog]
  );
  const refreshSaved = useCallback(() => {
    setSaved(listProjects());
    // A sync can take one off the list, or put one back.
    refreshDeleted();
  }, [refreshDeleted]);
  // The list isn't read again for each auto-save, so it's behind when that stops.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => refreshSaved(), [prefs.autosave, refreshSaved]);
  const account = useAccount(onSynced, refreshSaved);
  const { sync, user } = account;

  // A pause in the typing, as with a live page: one trip, not one per key.
  useEffect(() => {
    if (!user || !projectId) return;
    const timer = window.setTimeout(sync, 3000);
    return () => window.clearTimeout(timer);
  }, [site, user, projectId, sync]);

  // Somebody else may be changing it right now, so ask more often than for a site
  // of one's own. Nothing comes back when nothing has changed.
  const together = !!user && !!team;
  useEffect(() => {
    if (!together || showStart) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") sync();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [together, showStart, sync]);

  const signIn = async () => {
    if (account.status === "off") {
      dialog.alert({
        title: "Signing in isn't switched on yet",
        message:
          "Your sites are saved in this browser, and you can use everything but messages and accounts without it.",
      });
      return;
    }
    if (await account.signIn()) return;
    dialog.alert({
      title: "Couldn't start signing in",
      message: "Check your internet connection and try again.",
    });
  };

  /** Asks, if there are changes only auto-save would have kept. False means don't. */
  const mayLoseChanges = async (doing: string): Promise<boolean> =>
    !changed ||
    dialog.confirm({
      title: `"${site.title}" has changes you haven't saved`,
      message: `${doing} loses them. To keep them, go back to the site and press Save.`,
      confirmLabel: "Lose them",
      danger: true,
    });

  const signOut = async () => {
    if (!user || !(await mayLoseChanges("Signing out"))) return;
    // Everything has to be safely there before it's taken off here.
    if (!(await sync())) {
      const anyway = await dialog.confirm({
        title: "Some changes aren't in your account yet",
        message: "They'll stay in this browser, where anyone who uses it can see them.",
        confirmLabel: "Sign out anyway",
        danger: true,
      });
      if (!anyway) return;
    }
    if (!(await account.signOut())) {
      dialog.alert({ title: "Couldn't sign out", message: "Try again in a moment." });
      return;
    }
    const gone = forgetAccount(user.id);
    await forgetKept(user.id, gone);
    if (projectId && gone.includes(projectId)) {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(CURRENT_KEY);
    }
    window.location.reload();
  };

  const deleteAccount = async () => {
    if (!user) return;
    const ok = await dialog.confirm({
      title: "Delete your account?",
      message:
        "Your messages go for good, and so do the copies of your sites in the account. Pages you put online with Live are taken down. Sites in this browser stay here. This can't be undone.",
      confirmLabel: "Delete my account",
      danger: true,
    });
    if (!ok) return;
    const deleted = await fetch("/api/account", { method: "DELETE" }).then((r) => r.ok, () => false);
    if (!deleted) {
      dialog.alert({ title: "Couldn't delete it", message: "Try again in a moment." });
      return;
    }
    // Only clears the cookie by now; there's no session left for it to end.
    await account.signOut();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(outliveAccount(user.id, site)));
    window.location.reload();
  };

  // ---- the contact form ----

  const inbox = useInbox(user?.id ?? null);
  const hasForm = site.pages.some((p) => p.blocks.some(reachesOwner));
  const hasContact = site.pages.some((p) => p.blocks.some((b) => b.type === "form"));
  const loose = inbox.isLoose(site.inbox);
  // A site opened from somebody else's file still sends to them.
  const inboxElsewhere =
    !!site.inbox && !!inbox.inboxes && !inbox.inboxes.includes(site.inbox);

  const { create: createInbox } = inbox;
  const connecting = useRef(false);
  const connectForm = useCallback(async () => {
    if (connecting.current) return;
    connecting.current = true;
    const from = site;
    const id = await createInbox(from.title);
    connecting.current = false;
    // Unless a different site has been opened while waiting.
    if (id) {
      setSite((s) => (s.inbox === from.inbox && s.pages[0].id === from.pages[0].id ? { ...s, inbox: id } : s));
    }
  }, [site, createInbox, setSite]);

  // Signed in with a form on the page: nothing to ask, so just connect it.
  // Waits for the inbox to load, which is also how we know there's a connection.
  // One that's really another site's gets its own, or both would show the same messages.
  const borrowed =
    !!site.inbox && (loose || !!inbox.inboxes?.includes(site.inbox)) && borrowsInbox(site, projectId, saved);
  // Stars don't need an account. Not until they're used, though, or everybody who
  // looked at a template would leave an empty inbox behind.
  const starsNow = account.available && !user && hasForm && (!!rating || showPublish);
  const needsInbox = hasForm && !owner && (!!inbox.inboxes || starsNow) && (!site.inbox || borrowed);
  useEffect(() => {
    if (!needsInbox) return;
    const timer = window.setTimeout(connectForm, starsNow ? 0 : 400);
    return () => window.clearTimeout(timer);
  }, [needsInbox, starsNow, connectForm]);
  /** For this site alone. */
  const ownInbox = borrowed ? undefined : site.inbox;
  const unreadHere = (ownInbox && inbox.unreadIn[ownInbox]) || 0;

  // Keep the active page pointing at something real.
  const activePage: Page = useMemo(
    () => site.pages.find((p) => p.id === activePageId) ?? site.pages[0],
    [site.pages, activePageId]
  );

  /** One step back or forward, showing the page it happened on. */
  const step = useCallback(
    (redo: boolean) => {
      const target = redo ? redoTo : undoTo;
      if (!target || dragInFrame.current) return;
      // Whatever holds the caret won't take new text while it does, here or in
      // the frame — so let go of it, and let the preview be rebuilt.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      editingInFrame.current = false;
      rebuildWhenDone.current = false;
      skipPreviewRebuild.current = false;
      const page = pageTouched(site, target);
      if (page) setActivePageId(page);
      if (redo) stepForward();
      else stepBack();
    },
    [site, undoTo, redoTo, stepBack, stepForward]
  );

  /** Scroll the page to a block. `soon` waits for the page to be drawn with it on. */
  const showBlock = useCallback((id: string, soon: boolean) => {
    if (soon) showWhenDrawn.current = id;
    else previewFrame.current?.contentWindow?.postMessage({ type: "sb:cmd", cmd: "reveal", value: id }, "*");
  }, []);

  // A panel coming up takes half the page away, often the half with the block in it.
  useEffect(() => {
    if (sheet === "side" && tab === "block" && selectedId) showBlock(selectedId, false);
  }, [sheet, tab, selectedId, showBlock]);

  /**
   * A picture dropped on the page goes into the image it landed on, or after whatever
   * else it landed on. `alwaysNew` is for one that mustn't take another's place.
   */
  const pageId = activePage?.id;
  const addPicture = useCallback(
    async (file: Picture, blockId: string | null, alwaysNew = false) => {
      setAddingPicture(true);
      try {
        const src = await keepPicture(file);
        const fresh = newBlock("image");
        // The default description is of the default picture.
        fresh.props = { ...fresh.props, src, alt: "" };
        setSite((s) => ({
          ...s,
          pages: s.pages.map((page) => {
            if (page.id !== pageId) return page;
            const at = page.blocks.findIndex((b) => b.id === blockId);
            const next = [...page.blocks];
            if ((next[at]?.type === "image" || next[at]?.type === "split") && !alwaysNew) {
              next[at] = { ...next[at], props: { ...next[at].props, src } };
            } else {
              next.splice(at === -1 ? next.length : at + 1, 0, fresh);
            }
            return { ...page, blocks: next };
          }),
        }));
        if (alwaysNew) {
          setSelectedId((was) => (was === blockId ? fresh.id : was));
          showBlock(fresh.id, true);
        }
      } catch (e) {
        dialog.alert({
          title: "That picture didn't go on",
          message: e instanceof Error ? e.message : "Try again in a moment.",
        });
      } finally {
        setAddingPicture(false);
      }
    },
    [pageId, setSite, dialog, showBlock]
  );

  // A file dropped just outside the page would otherwise be opened by the
  // browser, in place of the app.
  useEffect(() => {
    const ignore = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    };
    window.addEventListener("dragover", ignore);
    window.addEventListener("drop", ignore);
    return () => {
      window.removeEventListener("dragover", ignore);
      window.removeEventListener("drop", ignore);
    };
  }, []);

  // Clicks inside the preview: select a block, or follow a nav link.
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      const data = e.data;
      if (data?.type === "sb:select") {
        setSelectedId(data.id ?? null);
        if (data.id) setTab("block");
      } else if (data?.type === "sb:edit") {
        // An edit made directly on the page. Rich text is sanitised on the way
        // in, exactly as it is on the way out.
        const { block, path, kind, value } = data;
        if (typeof block !== "string" || typeof path !== "string") return;
        const clean =
          kind === "plain"
            ? String(value ?? "").replace(/\s*\n\s*/g, " ")
            : sanitizeRich(value);
        skipPreviewRebuild.current = true;
        setSite((s) => ({
          ...s,
          pages: s.pages.map((page) => ({
            ...page,
            blocks: page.blocks.map((b) =>
              b.id === block ? { ...b, props: setByPath(b.props, path, clean) } : b
            ),
          })),
        }));
      } else if (data?.type === "sb:scroll") {
        if (typeof data.y === "number") frameScroll.current = data.y;
      } else if (data?.type === "sb:box" || data?.type === "sb:size") {
        // A button dragged, resized or rounded off on the page, or a picture resized. The frame has
        // already moved the pixels; this is the value catching up.
        const { block, prefix, patch } = data;
        if (typeof block !== "string" || !patch || typeof patch !== "object") return;
        skipPreviewRebuild.current = true;
        setSite((s) => ({
          ...s,
          pages: s.pages.map((page) => ({
            ...page,
            blocks: page.blocks.map((b) =>
              b.id === block
                ? { ...b, props: data.type === "sb:size" ? applySize(b.props, patch) : applyBox(b.props, String(prefix ?? ""), patch) }
                : b
            ),
          })),
        }));
      } else if (data?.type === "sb:ready") {
        // A new frame, so nobody is typing in it yet. The one it replaces may
        // have gone with the caret still in it, and never said it had stopped.
        if (e.source !== previewFrame.current?.contentWindow) return;
        editingInFrame.current = false;
        if (showWhenDrawn.current) {
          previewFrame.current?.contentWindow?.postMessage({ type: "sb:cmd", cmd: "reveal", value: showWhenDrawn.current }, "*");
          showWhenDrawn.current = null;
        }
        if (rebuildWhenDone.current && !dragInFrame.current) {
          rebuildWhenDone.current = false;
          setRebuildTick((tick) => tick + 1);
        }
      } else if (data?.type === "sb:editing") {
        editingInFrame.current = !!data.active;
        // Anything that wanted a rebuild while they were typing happens now.
        if (!data.active && rebuildWhenDone.current) {
          rebuildWhenDone.current = false;
          setRebuildTick((tick) => tick + 1);
        }
      } else if (data?.type === "sb:move") {
        // A block was dragged somewhere else on the page. Done with setSite
        // rather than the page helpers because this listener is registered once
        // and would otherwise be holding a stale page.
        const { id, slot } = data;
        if (typeof id !== "string" || typeof slot !== "number") return;
        setSite((s) => ({
          ...s,
          pages: s.pages.map((page) => {
            const from = page.blocks.findIndex((b) => b.id === id);
            if (from === -1) return page;
            const next = [...page.blocks];
            const [moved] = next.splice(from, 1);
            // Lifting the block out shifts every slot below it up by one.
            next.splice(slot > from ? slot - 1 : slot, 0, moved);
            return { ...page, blocks: next };
          }),
        }));
        setSelectedId(id);
      } else if (data?.type === "sb:dragging") {
        dragInFrame.current = !!data.active;
        setDraggingInFrame(!!data.active);
        // A move that arrived mid-drag was held back; now the drag is over, the
        // document can be rebuilt with the blocks in their new order.
        if (!data.active && rebuildWhenDone.current) {
          rebuildWhenDone.current = false;
          setRebuildTick((tick) => tick + 1);
        }
      } else if (data?.type === "sb:history") {
        step(!!data.redo);
      } else if (data?.type === "sb:file") {
        if (data.file instanceof Blob) {
          addPicture(data.file, typeof data.block === "string" ? data.block : null);
        }
      } else if (data?.type === "sb:blocks") {
        frameBlocks.current = Array.isArray(data.blocks) ? data.blocks : [];
      } else if (data?.type === "sb:sel") {
        if (!data.active) {
          setSelection(null);
          return;
        }
        const box = previewFrame.current?.getBoundingClientRect();
        setSelection({
          ...(data as SelectionState),
          frame: { top: box?.top ?? 0, left: box?.left ?? 0, width: box?.width ?? 0 },
        });
      } else if (data?.type === "sb:external") {
        // A link that leaves the site — ask before following it.
        if (typeof data.href === "string") setExternalHref(data.href);
      } else if (data?.type === "sb:rate") {
        if (![1, 2, 3, 4, 5].includes(data.stars)) return;
        const from = e.source;
        setRating({
          stars: data.stars,
          email: String(data.email ?? "").slice(0, 200),
          message: String(data.message ?? "").slice(0, 2000),
          name: String(data.name ?? "").slice(0, 200),
          done: (result) => from?.postMessage({ type: "sb:rated", result }, { targetOrigin: "*" }),
        });
      } else if (data?.type === "sb:page") {
        setSite((s) => {
          const target = s.pages.find((p) => p.slug === data.slug);
          if (target) {
            setActivePageId(target.id);
            setSelectedId(null);
          }
          return s;
        });
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [setSite, step, addPicture]);

  useEffect(() => {
    if (externalHref === null) return;
    if (!prefs.askLinks && /^(https?|mailto|tel):/i.test(externalHref)) {
      window.open(externalHref, "_blank", "noopener,noreferrer");
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setExternalHref(null);
      return;
    }
    let cancelled = false;
    (async () => {
      await dialog.confirm({
        ...externalLinkPrompt(externalHref),
        // Runs inside the click itself, so the browser doesn't block the tab.
        onConfirm: () => {
          if (isOpenable(externalHref)) {
            window.open(externalHref, "_blank", "noopener,noreferrer");
          }
        },
      });
      if (!cancelled) setExternalHref(null);
    })();
    return () => {
      cancelled = true;
    };
  }, [externalHref, dialog, prefs.askLinks]);

  // Undo and redo. The frame has its own copy of this, because a key pressed in
  // there is never heard out here.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      if (dialogOpen || showStart || showPreview || showPublish || showAccount || showInbox || showSettings || showVisitors || showVersions || showDeleted || sharing || invite || getting || rating) return;
      // Boxes that aren't part of the site keep the browser's own undo.
      if (e.target instanceof Element && e.target.closest("[data-native-undo]")) return;
      e.preventDefault();
      step(key === "y" || e.shiftKey);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, dialogOpen, showStart, showPreview, showPublish, showAccount, showInbox, showSettings, showVisitors, showVersions, showDeleted, sharing, invite, getting, rating]);

  // Escape closes the topmost layer. A dialog handles its own Escape first, so
  // answering one doesn't also close the preview underneath.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || dialogOpen) return;
      if (rating) setRating(null);
      else if (getting) setGetting(null);
      else if (showVisitors) setShowVisitors(false);
      else if (showVersions) setShowVersions(false);
      else if (showDeleted) setShowDeleted(false);
      else if (sharing) setSharing(null);
      else if (showAccount) setShowAccount(false);
      else if (showInbox) setShowInbox(false);
      else if (showSettings) setShowSettings(false);
      else if (showPublish) setShowPublish(false);
      else if (showPreview) setShowPreview(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showPreview, showPublish, showAccount, showInbox, showSettings, showVisitors, showVersions, showDeleted, sharing, invite, getting, rating, dialogOpen]);

  /** Apply a change to the page currently being edited. */
  const updateActivePage = useCallback(
    (fn: (page: Page) => Page) =>
      setSite((s) => ({
        ...s,
        pages: s.pages.map((p) => (p.id === (activePage?.id ?? "") ? fn(p) : p)),
      })),
    [activePage, setSite]
  );

  const blocks = activePage?.blocks ?? [];
  const selected = blocks.find((b) => b.id === selectedId) ?? null;
  const selectedIndex = blocks.findIndex((b) => b.id === selectedId);

  // ---- block operations ----

  const addBlock = (type: BlockType) => {
    const block = newBlock(type);
    // The panel it was picked from is covering the place it went.
    if (sheet) {
      setSheet(null);
      showBlock(block.id, true);
    }
    updateActivePage((page) => {
      // Footers belong at the bottom; everything else lands after the selection.
      const at = page.blocks.findIndex((b) => b.id === selectedId);
      const index = type === "footer" || at === -1 ? page.blocks.length : at + 1;
      const next = [...page.blocks];
      next.splice(index, 0, block);
      return { ...page, blocks: next };
    });
    setSelectedId(block.id);
    setTab("block");
  };

  /** Drop a new block into a particular gap, rather than after the selection. */
  const insertBlockAt = (type: BlockType, slot: number) => {
    const block = newBlock(type);
    updateActivePage((page) => {
      const next = [...page.blocks];
      next.splice(Math.max(0, Math.min(slot, next.length)), 0, block);
      return { ...page, blocks: next };
    });
    setSelectedId(block.id);
    setTab("block");
  };

  const updateProp = (key: string, value: unknown) =>
    updateActivePage((page) => ({
      ...page,
      blocks: page.blocks.map((b) =>
        b.id === selectedId ? { ...b, props: { ...b.props, [key]: value } } : b
      ),
    }));

  const setLink = useCallback(
    (path: string, value: string) =>
      setSite((s) => ({
        ...s,
        pages: s.pages.map((page) =>
          page.blocks.some((b) => b.id === selectedId)
            ? {
                ...page,
                blocks: page.blocks.map((b) =>
                  b.id === selectedId ? { ...b, props: setByPath(b.props, path, value) } : b
                ),
              }
            : page
        ),
      })),
    [setSite, selectedId]
  );

  const removeBlock = (id: string) => {
    updateActivePage((page) => ({ ...page, blocks: page.blocks.filter((b) => b.id !== id) }));
    setSelectedId((cur) => (cur === id ? null : cur));
  };

  const askRemoveBlock = async (block: Block) => {
    if (prefs.confirmDelete) {
      const ok = await dialog.confirm({
        title: `Delete "${blockLabel(block)}"?`,
        message: "Undo brings it back, if you change your mind.",
        confirmLabel: "Delete block",
        danger: true,
      });
      if (!ok) return;
    }
    removeBlock(block.id);
  };

  const copyBlock = (block: Block): boolean => {
    try {
      localStorage.setItem(COPIED_KEY, JSON.stringify(block));
      // Pasting uses whichever was copied last, so a picture from before has to go.
      copyText(blockLabel(block));
      return true;
    } catch {
      return false;
    }
  };

  const pasteBlock = () => {
    let copied: Block;
    try {
      copied = JSON.parse(localStorage.getItem(COPIED_KEY) ?? "null");
    } catch {
      return;
    }
    if (typeof copied?.type !== "string" || !copied.props || typeof copied.props !== "object") return;
    const fresh: Block = { ...copied, id: newId(copied.type) };
    updateActivePage((page) => {
      const at = page.blocks.findIndex((b) => b.id === selectedId);
      const next = [...page.blocks];
      next.splice(at === -1 ? next.length : at + 1, 0, fresh);
      return { ...page, blocks: next };
    });
    setSelectedId(fresh.id);
    setTab("block");
  };

  const duplicateBlock = (id: string) => {
    let copyId = "";
    updateActivePage((page) => {
      const at = page.blocks.findIndex((b) => b.id === id);
      if (at === -1) return page;
      const source = page.blocks[at];
      copyId = newId(source.type);
      const copy: Block = { ...source, id: copyId, props: structuredClone(source.props) };
      const next = [...page.blocks];
      next.splice(at + 1, 0, copy);
      return { ...page, blocks: next };
    });
    if (copyId) setSelectedId(copyId);
  };

  const moveBlock = (from: number, to: number) =>
    updateActivePage((page) => {
      if (to < 0 || to >= page.blocks.length) return page;
      const next = [...page.blocks];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return { ...page, blocks: next };
    });

  /** Blocky offers these as a button, so it's always the person who opens one. */
  const openWindow = (window: Window) => {
    if (window === "publish") setShowPublish(true);
    else if (window === "preview") setShowPreview(true);
    else if (window === "settings") setShowSettings(true);
    else if (window === "visitors") setShowVisitors(true);
    else if (window === "versions") setShowVersions(true);
    else if (window === "together") setSharing("join");
    else if (window === "handover") setSharing(owner ? "join" : "hand");
    else if (window === "theme") {
      setTab("theme");
      setSheet("side");
    }
    else if (window === "download") download();
    else if (!user) signIn();
    else if (window === "messages") setShowInbox(true);
    else setShowAccount(true);
  };

  // ---- page operations ----

  const addPage = () => {
    setSite((s) => {
      const page = newPage(`Page ${s.pages.length + 1}`, s.pages);
      setActivePageId(page.id);
      setSelectedId(null);
      setRenamingId(page.id);
      return { ...s, pages: [...s.pages, page] };
    });
  };

  const duplicatePage = (id: string) => {
    const at = site.pages.findIndex((p) => p.id === id);
    if (at === -1) return;
    const source = site.pages[at];
    const copy = newPage(
      `${source.name} copy`,
      site.pages,
      source.blocks.map((b) => ({ ...b, id: newId(b.type), props: structuredClone(b.props) }))
    );
    setSite((s) => {
      const pages = [...s.pages];
      pages.splice(at + 1, 0, copy);
      return { ...s, pages };
    });
    setActivePageId(copy.id);
    setSelectedId(null);
  };

  const deletePage = async (id: string) => {
    const target = site.pages.find((p) => p.id === id);
    if (!target || site.pages.length < 2) return;
    const count = target.blocks.length;
    if (count > 0) {
      const ok = await dialog.confirm({
        title: `Delete "${target.name}"?`,
        message: `It has ${count} block${count === 1 ? "" : "s"} on it, which will go too.`,
        confirmLabel: "Delete page",
        danger: true,
      });
      if (!ok) return;
    }
    setSite((s) => withoutPage(s, id));
    if (activePageId === id) setSelectedId(null);
  };

  const movePage = (from: number, to: number) =>
    setSite((s) => {
      if (to < 0 || to >= s.pages.length) return s;
      const pages = [...s.pages];
      const [moved] = pages.splice(from, 1);
      pages.splice(to, 0, moved);
      return { ...s, pages };
    });

  // ---- files ----

  const downloadFile = (contents: string, filename: string, mime: string) => {
    const blob = new Blob([contents], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const download = () =>
    downloadFile(
      // Carries the project inside it, so this same file can be opened again.
      exportHtml(site, { embedProject: true }),
      `${site.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site"}.html`,
      "text/html"
    );

  /** Opens either a project file or a page exported from here. */
  const openProject = async (file: File) => {
    try {
      const text = await file.text();
      const raw = /^\s*[{[]/.test(text) ? JSON.parse(text) : projectFromHtml(text);
      if (raw === null) {
        dialog.alert({
          title: "That page can't be opened",
          message:
            "It's an HTML file, but it wasn't made here — only pages exported from Sitebuilder carry the project inside them.",
        });
        return;
      }
      if (isBackup(raw)) {
        const { added, already, failed } = restoreBackup(raw);
        refreshSaved();
        sync();
        setShowSettings(false);
        setShowStart(true);
        dialog.alert({
          title: failed ? "Some sites didn't fit" : "Your sites are back",
          message:
            `${added} put back` +
            (already ? `, ${already} here already` : "") +
            (failed ? `, and ${failed} that this browser has no room for` : "") +
            ".",
        });
        return;
      }
      const opened = migrate(raw);
      if (!(await keepCurrent())) return;
      // After that, as it may have just been saved.
      const parsed = notAnother(opened);
      leaveUnsaved(null);
      openSite(parsed);
      // Or nothing after this would be autosaved until the next reload.
      setIsFirstRun(false);
      setProjectId(null);
      localStorage.removeItem(CURRENT_KEY);
      setShowStart(false);
      setActivePageId(parsed.pages[0].id);
      setSelectedId(null);
    } catch {
      dialog.alert({
        title: "That file didn't open",
        message: "It doesn't look like a site made in Sitebuilder.",
      });
    }
  };

  /** Save into the app's own storage (not a file on the computer). */
  const saveToApp = () => {
    const id = saveProject(site, site.title, projectId ?? undefined);
    if (!id) {
      setSaveState("error");
      return;
    }
    setProjectId(id);
    localStorage.setItem(CURRENT_KEY, id);
    // Somebody pressing Save means this one, however soon after the last.
    openedProject.current = id;
    keepVersion(id, site, true);
    refreshSaved();
    sync();
    setSaveState("saved");
    window.setTimeout(() => setSaveState("idle"), 1600);
  };

  // The other shortcuts. Pressed in the preview they arrive as a message, since
  // a key pressed in there is never heard out here. Set up afresh each time, so
  // they always act on what's on screen now.
  const covered =
    dialogOpen || showStart || showPreview || showPublish || showAccount || showInbox || showSettings || showVisitors || showVersions || showDeleted || !!sharing || !!invite || !!getting || !!rating;
  useEffect(() => {
    const press = (what: unknown) => {
      if (covered) return;
      if (what === "save") saveToApp();
      else if (!selected) return;
      else if (what === "duplicate") duplicateBlock(selected.id);
      else if (what === "delete") askRemoveBlock(selected);
      else if (what === "copy") copyBlock(selected);
      // Never gone from here without being somewhere else first.
      else if (what === "cut" && copyBlock(selected)) removeBlock(selected.id);
      else if (what === "deselect") setSelectedId(null);
    };
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const command = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
      if (command && key === "s") {
        // Even behind a window: nobody wants the browser's "save this page".
        e.preventDefault();
        press("save");
        return;
      }
      const typing =
        e.target instanceof Element &&
        e.target.closest("input, textarea, [contenteditable], [role=listbox]");
      if (typing) return;
      const words = window.getSelection();
      if (command && key === "d") {
        e.preventDefault();
        press("duplicate");
      } else if (command && (key === "c" || key === "x") && (!words || words.isCollapsed)) {
        press(key === "c" ? "copy" : "cut");
      } else if (key === "escape") {
        press("deselect");
      } else if (!e.metaKey && !e.ctrlKey && (key === "delete" || key === "backspace")) {
        press("delete");
      }
    };
    const paste = (pasted: Pasted, blockId: string | null) => {
      if (covered || addingPicture) return;
      const picture = pictureIn(pasted);
      if (!picture) return blockId ? undefined : pasteBlock();
      const at = blockId ?? selectedId;
      const there = activePage?.blocks.find((b) => b.id === at);
      // Only a stand-in gives way: two pasted one after the other are two pictures.
      const waiting = (there?.type === "image" || there?.type === "split") && (!there.props.src || STAND_INS.includes(there.props.src));
      addPicture(picture, at, !waiting);
    };
    const onPaste = (e: ClipboardEvent) => {
      if (e.target instanceof Element && e.target.closest("input, textarea, [contenteditable]")) return;
      e.preventDefault();
      paste(readClipboard(e.clipboardData), null);
    };
    // Safari only pastes outside a text box on a page that says it wants it.
    const onBeforePaste = (e: Event) => {
      if (!(e.target instanceof Element && e.target.closest("input, textarea, [contenteditable]"))) e.preventDefault();
    };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== previewFrame.current?.contentWindow) return;
      if (e.data?.type === "sb:key") press(e.data.press);
      else if (e.data?.type === "sb:paste") {
        const { file, html, text, block } = e.data;
        paste(
          { file: file instanceof Blob ? file : null, html: String(html ?? ""), text: String(text ?? "") },
          typeof block === "string" ? block : null
        );
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("paste", onPaste);
    window.addEventListener("beforepaste", onBeforePaste);
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("beforepaste", onBeforePaste);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("message", onMessage);
    };
  });

  const hasWork = site.pages.some((p) => p.blocks.length > 0);

  // Once it's been changed: opening a template to look at it isn't worth keeping.
  useEffect(() => {
    if (!prefs.autosave || projectId || !loaded || isFirstRun || !hasWork) return;
    const timer = window.setTimeout(() => {
      if (untouched.current === site) return;
      const id = saveProject(site, site.title);
      if (!id) return;
      setProjectId(id);
      localStorage.setItem(CURRENT_KEY, id);
      refreshSaved();
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [prefs.autosave, projectId, loaded, isFirstRun, hasWork, site, refreshSaved]);

  const saveCopy = () => {
    const id = saveProject(copyOf(site), `${site.title} copy`);
    if (!id) {
      dialog.alert({
        title: "No room to save",
        message: "This browser's storage is full. Download the site as a file instead.",
      });
      return;
    }
    refreshSaved();
    sync();
    dialog.alert({
      title: "Copy saved",
      message: `It's on the home page, called "${site.title} copy".`,
    });
  };

  /** Before another site takes this one's place. False means don't. */
  const keepCurrent = async (): Promise<boolean> => {
    if (projectId) return mayLoseChanges("Opening something else");
    if (!hasWork || untouched.current === site) return true;
    if (prefs.autosave && saveProject(site, site.title)) {
      refreshSaved();
      return true;
    }
    return dialog.confirm({
      title: `"${site.title}" isn't saved`,
      message: "Opening something else replaces it, and it can't be got back.",
      confirmLabel: "Replace it",
      danger: true,
    });
  };

  const goHome = () => {
    refreshSaved();
    setShowStart(true);
  };

  const openSaved = async (project: SavedProject) => {
    if (!(await keepCurrent())) return;
    leaveUnsaved(null);
    // The list on screen can be older than what's kept.
    openSite((getProject(project.id) ?? project).site);
    setProjectId(project.id);
    localStorage.setItem(CURRENT_KEY, project.id);
    setActivePageId(project.site.pages[0].id);
    setSelectedId(null);
    setIsFirstRun(false);
    setShowStart(false);
  };

  /** After saying yes to a link: the site is in the account now, so fetch it. */
  const openAccepted = async (id: string) => {
    forgetInvite();
    setInvite(null);
    // One may have been under way since before it was there.
    await sync();
    if (!getProject(id)) await sync();
    refreshSaved();
    const project = getProject(id);
    if (project) return openSaved(project);
    dialog.alert({ title: "It's yours to open", message: "It turns up on the home page in a moment." });
  };

  /** Stop working on somebody else's site. */
  const leaveSite = async (project: SavedProject, whose: string) => {
    const ok = await dialog.confirm({
      title: `Stop working on "${project.name}"?`,
      message: `It stays with ${whose}, with everything you've done. To come back you need a new link.`,
      confirmLabel: "Stop working on it",
      danger: true,
    });
    if (!ok) return;
    try {
      // What was typed last goes with it.
      await sync();
      await deleteFromCloud(project.id);
    } catch {
      dialog.alert({ title: "That didn't work", message: "Your account couldn't be reached. Try again in a moment." });
      return;
    }
    deleteProject(project.id);
    forgetDeleted(project.id).catch(() => {});
    setSharing(null);
    if (projectId === project.id) {
      const blank = emptySite();
      leaveUnsaved(blank);
      openSite(blank);
      setProjectId(null);
      localStorage.removeItem(CURRENT_KEY);
      setShowStart(true);
    }
    refreshSaved();
  };

  const removeSaved = async (project: SavedProject) => {
    if (project.team?.owner) return leaveSite(project, project.team.owner);
    const ok = await dialog.confirm({
      title: `Delete "${project.name}"?`,
      message:
        (project.synced ? "It goes from your account too, on every computer. " : "") +
        (project.team ? "The people who work on it with you lose it as well. " : "") +
        (addressOf(project.site).live
          ? "The page you put online stays up: to take it down, open the site and press Publish first. "
          : "") +
        (prefs.plan === "free"
          ? "It's kept for 30 days, and getting it back is part of Plus."
          : "You can get it back for 30 days, under Deleted."),
      confirmLabel: "Delete site",
      danger: true,
    });
    if (!ok) return;
    try {
      // The list on screen can be older than what's kept.
      await putAside(getProject(project.id) ?? project);
    } catch {
      const anyway = await dialog.confirm({
        title: "It can't be kept in this browser",
        message: "So deleting it is for good, and can't be undone.",
        confirmLabel: "Delete it for good",
        danger: true,
      });
      if (!anyway) return;
    }
    if (user && project.synced?.user === user.id) {
      try {
        await deleteFromCloud(project.id);
      } catch {
        // Taken off here alone, it would only come back with the next sync.
        dialog.alert({
          title: "Couldn't delete it",
          message: "Your account couldn't be reached. Try again in a moment.",
        });
        return;
      }
    }
    deleteProject(project.id);
    if (projectId === project.id) {
      leaveUnsaved(site);
      setProjectId(null);
      localStorage.removeItem(CURRENT_KEY);
    }
    refreshSaved();
  };

  const getBack = async (one: Deleted) => {
    if (!(await bringBack(one))) {
      dialog.alert({
        title: "No room to put it back",
        message: "This browser's storage is full. Delete a site you don't need first.",
      });
      return;
    }
    refreshSaved();
    sync();
    // Looking at the last one gone from the list is no use to anybody.
    if (deleted.length === 1) setShowDeleted(false);
  };

  const forgetForGood = async (one: Deleted) => {
    const ok = await dialog.confirm({
      title: `Delete "${one.name}" for good?`,
      message: "Its older versions go too. This can't be undone.",
      confirmLabel: "Delete for good",
      danger: true,
    });
    if (!ok) return;
    await forgetDeleted(one.id).catch(() => {});
    refreshDeleted();
  };

  const copySaved = (project: SavedProject) => {
    duplicateProject(project.id);
    refreshSaved();
    sync();
  };

  useEffect(() => {
    // Nothing to build behind the home page. Keeping the last document around
    // would also put it in the frame for an instant when the editor opens, and
    // replacing a document that's still loading can leave a preview that looks
    // right and ignores every click.
    if (!loaded || showStart) {
      skipPreviewRebuild.current = false;
      editingInFrame.current = false;
      dragInFrame.current = false;
      rebuildWhenDone.current = false;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPreviewDoc(null);
      setDraggingInFrame(false);
      return;
    }
    // Skip exactly one rebuild after an edit that came from inside the frame:
    // replacing the document would throw away the caret mid-word.
    if (skipPreviewRebuild.current) {
      skipPreviewRebuild.current = false;
      return;
    }
    if (editingInFrame.current || dragInFrame.current) {
      // Replacing the document mid-drag would take away the very handle the
      // pointer is holding, so this waits until the drag lets go.
      rebuildWhenDone.current = true;
      return;
    }
    setSelection(null);
    // A different page starts at the top; the same page carries on where it was.
    const pageId = activePage?.id ?? "";
    if (scrolledPage.current !== pageId) {
      scrolledPage.current = pageId;
      frameScroll.current = 0;
    }
    setPreviewDoc({
      id: ++builds.current,
      html: previewHtml(site, pageId, selectedId, frameScroll.current),
    });
    // selectedId deliberately isn't a dependency: selecting a block only moves
    // an outline, and rebuilding the document for that would drop the caret the
    // click just placed. The frame is told about it instead, below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [site, activePage, rebuildTick, loaded, showStart]);

  useEffect(() => {
    previewFrame.current?.contentWindow?.postMessage(
      { type: "sb:cmd", cmd: "select", value: selectedId },
      "*"
    );
  }, [selectedId, previewDoc]);

  const sendCommand = useCallback((command: Command) => {
    previewFrame.current?.contentWindow?.postMessage(command, "*");
  }, []);

  /** Anything else the frame should do — kept apart from text formatting. */
  const sendFrame = useCallback((cmd: Record<string, unknown>) => {
    previewFrame.current?.contentWindow?.postMessage({ type: "sb:cmd", ...cmd }, "*");
  }, []);

  /**
   * Dragging a block type out of the palette and onto the page.
   *
   * The pointer is captured here rather than in the frame: once it crosses into
   * the iframe the frame would otherwise swallow the movement, and a sandboxed
   * frame can't be relied on to read a dataTransfer set out here. So the app
   * follows the pointer itself, works out which gap it's over from the geometry
   * the frame reported, and tells the frame where to draw the line.
   */
  const paletteHandlers = (type: BlockType) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      // Where the palette is a panel over the page, a finger on it is scrolling.
      if (e.pointerType === "touch" && !window.matchMedia("(min-width: 64rem)").matches) return;
      paletteDrag.current = {
        type,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
      const drag = paletteDrag.current;
      if (!drag || drag.pointerId !== e.pointerId) return;

      // A few pixels of slack, so a slightly wobbly click is still a click.
      if (!drag.moved) {
        if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 5) return;
        drag.moved = true;
        sendFrame({ cmd: "dragProbe" });
      }
      setDragGhost({ type: drag.type, x: e.clientX, y: e.clientY });

      const box = previewFrame.current?.getBoundingClientRect();
      const inside =
        box &&
        e.clientX >= box.left &&
        e.clientX <= box.right &&
        e.clientY >= box.top &&
        e.clientY <= box.bottom;
      if (!box || !inside) {
        dropSlot.current = null;
        sendFrame({ cmd: "dropLine", index: null });
        return;
      }

      // The frame reported its own coordinates, so take its corner off first.
      const y = e.clientY - box.top;

      // Held near an edge, walk the page along — otherwise a long page could
      // only take a drop somewhere already on screen. The frame sends fresh
      // geometry back each time it moves.
      const margin = 60;
      if (y < margin) sendFrame({ cmd: "scrollBy", by: -14 });
      else if (y > box.height - margin) sendFrame({ cmd: "scrollBy", by: 14 });

      const list = frameBlocks.current;
      let slot = list.length;
      for (let i = 0; i < list.length; i++) {
        if (y < list[i].top + (list[i].bottom - list[i].top) / 2) {
          slot = i;
          break;
        }
      }
      dropSlot.current = slot;
      sendFrame({ cmd: "dropLine", index: slot });
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      const drag = paletteDrag.current;
      setDragGhost(null);
      sendFrame({ cmd: "dropLine", index: null });
      if (drag && drag.pointerId === e.pointerId && drag.moved && dropSlot.current !== null) {
        insertBlockAt(drag.type, dropSlot.current);
      }
      dropSlot.current = null;
      // Cleared after the click that follows has had its look at it.
      window.setTimeout(() => {
        paletteDrag.current = null;
      }, 0);
    },
    onPointerCancel: () => {
      paletteDrag.current = null;
      setDragGhost(null);
      dropSlot.current = null;
      sendFrame({ cmd: "dropLine", index: null });
    },
    onClick: () => {
      // A drag has already put the block where it was dropped; only a plain
      // click should fall back to adding it after the selection.
      if (!paletteDrag.current?.moved) addBlock(type);
    },
  });

  /**
   * A rich field edited in the panel. Push it into the frame and skip the
   * rebuild: replacing the document would reset its scroll position, and would
   * fight a caret sitting in that same text on the page.
   */
  const syncToPage = useCallback(
    (path: string, html: string) => {
      if (!selectedId) return;
      skipPreviewRebuild.current = true;
      previewFrame.current?.contentWindow?.postMessage(
        { type: "sb:cmd", cmd: "setField", block: selectedId, path, value: html },
        "*"
      );
    },
    [selectedId]
  );

  const startFrom = async (next: Site) => {
    if (!(await keepCurrent())) return;
    leaveUnsaved(next);
    openSite(next);
    setProjectId(null);
    localStorage.removeItem(CURRENT_KEY);
    setActivePageId(next.pages[0].id);
    setSelectedId(null);
    setTab("block");
    // An empty page on a phone is a white screen with nothing on it to press.
    setSheet(next.pages[0].blocks.length === 0 ? "add" : null);
    setIsFirstRun(false);
    setShowStart(false);
  };

  /**
   * Is the address actually serving a page? A recorded address isn't proof —
   * a page can be taken down, or a host can still be building it.
   */
  const liveUrl = liveAddress?.url ?? null;
  const reachable =
    !liveUrl || checked?.url !== liveUrl ? "checking" : checked.online ? "online" : "offline";

  useEffect(() => {
    if (!liveUrl) return;
    let cancelled = false;
    fetch(`/api/check?url=${encodeURIComponent(liveUrl)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setChecked({ url: liveUrl, online: !!data?.online });
      })
      .catch(() => {
        if (!cancelled) setChecked({ url: liveUrl, online: false });
      });
    return () => {
      cancelled = true;
    };
    // Checked when the address changes, and again after an update lands.
  }, [liveUrl, liveVersion]);

  /**
   * Keep a site hosted here in step with what's on screen.
   *
   * Waits for a pause in the typing rather than firing on every keystroke, so a
   * sentence is one upload instead of forty. With auto-save off it waits for
   * Save: changes held back from your own list shouldn't be out in public.
   */
  const liveId = live?.id;
  const helping = !!owner && !!user;
  useEffect(() => {
    if (!loaded || !liveId || (!helping && !recallKey(liveId))) return;
    if (!prefs.autosave && (!projectId || changed)) return;
    const timer = window.setTimeout(async () => {
      setLiveStatus("saving");
      const ok = await updateLiveSite(liveId, exportHtml(site, { embedProject: true }), helping);
      setLiveStatus(ok ? "saved" : "error");
      if (ok) {
        setLiveVersion((version) => version + 1);
        window.setTimeout(() => setLiveStatus("idle"), 2000);
      }
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [site, liveId, helping, loaded, prefs.autosave, projectId, changed]);

  const goToPage = useCallback(
    (slug: string) => {
      const target = site.pages.find((p) => p.slug === slug);
      if (target) {
        setActivePageId(target.id);
        setSelectedId(null);
      }
    },
    [site.pages]
  );

  return (
    <PagesContext.Provider value={site.pages}>
      <ThemeContext.Provider value={site.theme}>
      <GoToPageContext.Provider value={goToPage}>
      <InlineSyncContext.Provider value={syncToPage}>
      <div className={showStart ? "" : "sb-editor flex h-dvh flex-col bg-white pb-[env(safe-area-inset-bottom)] text-slate-900"}>
        <input
          autoComplete="off"
          ref={fileInput}
          type="file"
          accept=".html,.json,text/html,application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) openProject(f);
            e.target.value = "";
          }}
        />
        {showStart && (
          <HomePage
            current={loaded && !isFirstRun && hasWork ? { site, projectId } : null}
            onContinue={() => setShowStart(false)}
            saved={saved}
            onPickTemplate={startFrom}
            onOpenSaved={openSaved}
            onDeleteSaved={removeSaved}
            onDuplicateSaved={copySaved}
            deleted={deleted.length}
            onDeleted={() => setShowDeleted(true)}
            onOpenFile={() => fileInput.current?.click()}
            onSettings={() => setShowSettings(true)}
            onGetPlan={(plan, yearly) => setGetting({ plan, yearly })}
            onInstall={canInstall ? askInstall : undefined}
            account={
              account.status === "asking"
                ? null
                : {
                    user,
                    onSignIn: signIn,
                    onShow: () => setShowAccount(true),
                    unread: inbox.unread,
                    onMessages: () => setShowInbox(true),
                  }
            }
          />
        )}

        {/* Follows the pointer while a block type is being carried out of the
            palette, so it's obvious something is being dragged rather than
            clicked. */}
        {dragGhost && (
          <div
            className="pointer-events-none fixed z-[120] flex items-center gap-1.5 rounded-md border border-indigo-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 shadow-lg"
            style={{ left: dragGhost.x + 12, top: dragGhost.y + 12 }}
          >
            <span className="text-indigo-600">{BLOCKS[dragGhost.type].icon}</span>
            {BLOCKS[dragGhost.type].name}
          </div>
        )}

        {addingPicture && (
          <div
            role="status"
            className="fixed bottom-5 left-1/2 z-[120] -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg"
          >
            Adding your picture…
          </div>
        )}

        {showAccount && user && (
          <AccountDialog
            email={user.email}
            syncError={account.syncError}
            onSignOut={signOut}
            onDelete={deleteAccount}
            onClose={() => setShowAccount(false)}
          />
        )}

        {showSettings && (
          <SettingsDialog
            site={showStart ? null : site}
            onChange={(patch) => setSite((s) => ({ ...s, ...patch }))}
            email={user?.email ?? null}
            savedCount={saved.length}
            onBackup={() => downloadFile(makeBackup(), "sitebuilder-backup.json", "application/json")}
            onRestore={() => fileInput.current?.click()}
            onInstall={canInstall ? askInstall : undefined}
            onAccount={() => {
              if (!user) return signIn();
              setShowSettings(false);
              setShowAccount(true);
            }}
            onPlan={() => {
              setShowSettings(false);
              setGetting({ plan: prefs.plan === "free" ? "plus" : prefs.plan });
            }}
            onClose={() => setShowSettings(false)}
          />
        )}

        {showInstall && (
          <InstallDialog signedIn={!!user} savedCount={saved.length} onClose={hideInstall} />
        )}

        {/* Stays underneath while a plan is got, to come back to. */}
        {showVisitors && (
          <VisitorsDialog
            site={site}
            owner={owner}
            hasPlan={prefs.plan !== "free"}
            onGetPlan={() => setGetting({ plan: "plus" })}
            onPublish={() => {
              setShowVisitors(false);
              setShowPublish(true);
            }}
            onClose={() => setShowVisitors(false)}
          />
        )}

        {showVersions && (
          <VersionsDialog
            projectId={projectId}
            startSlug={activePage?.slug}
            hasPlan={prefs.plan !== "free"}
            onGetPlan={() => setGetting({ plan: "plus" })}
            onSave={saveToApp}
            onRestore={goBackTo}
            onClose={() => setShowVersions(false)}
          />
        )}

        {sharing && (
          <ShareDialog
            key={sharing}
            kind={sharing}
            title={site.title}
            projectId={projectId}
            owner={owner}
            hasPlan={prefs.plan === "studio"}
            signedIn={!!user}
            onGetPlan={() => setGetting({ plan: "studio" })}
            onSignIn={signIn}
            onSave={saveToApp}
            onReady={sync}
            onLeave={() => {
              const project = projectId && getProject(projectId);
              if (project && owner) leaveSite(project, owner);
            }}
            onClose={() => setSharing(null)}
          />
        )}

        {invite && account.status !== "asking" && (
          <InviteDialog
            key={invite}
            token={invite}
            signedIn={!!user}
            onSignIn={signIn}
            onAccepted={openAccepted}
            onClose={() => {
              forgetInvite();
              setInvite(null);
            }}
          />
        )}

        {showDeleted && (
          <DeletedDialog
            deleted={deleted}
            hasPlan={prefs.plan !== "free"}
            onGetPlan={() => setGetting({ plan: "plus" })}
            onBringBack={getBack}
            onForget={forgetForGood}
            onClose={() => setShowDeleted(false)}
          />
        )}

        {getting && (
          <PlanDialog start={getting.plan} startYearly={getting.yearly} onClose={() => setGetting(null)} />
        )}

        {showInbox && user && (
          <InboxDialog
            messages={inbox.messages}
            unreadIn={inbox.unreadIn}
            site={showStart ? null : { title: site.title, inbox: ownInbox }}
            onRead={inbox.setRead}
            onShow={inbox.setOnPage}
            onRemove={inbox.remove}
            onClose={() => setShowInbox(false)}
          />
        )}

        {rating && (
          <RateDialog
            start={rating}
            title={site.title}
            inbox={ownInbox}
            comments={showsComments(site)}
            owner={owner}
            email={user?.email}
            available={account.available}
            onSent={inbox.refresh}
            onMessages={() => {
              setRating(null);
              setShowPreview(false);
              setShowInbox(true);
            }}
            onClose={() => setRating(null)}
          />
        )}

        {showPublish && (
          <PublishDialog
            site={site}
            owner={owner}
            warning={
              hasContact && (!ownInbox || loose)
                ? "This site has a contact form on it that isn't connected, so nobody will be able to send it. " +
                  (account.available
                    ? "Sign in first, and messages will come to you here."
                    : "It needs an account, and those aren't switched on here.")
                : hasForm && !ownInbox
                ? account.available
                  ? "The stars are still being connected. Give them a moment, or nobody will be able to send a rating."
                  : "The stars on this site have nowhere to send to, because accounts aren't switched on here."
                : null
            }
            onPublished={(where, record) =>
              setSite((s) => publishedTo(s, where, { ...record, at: Date.now() }))
            }
            onGone={(where) => setSite((s) => noLongerAt(s, where))}
            onVisitors={() => {
              setShowPublish(false);
              setShowVisitors(true);
            }}
            hasPlan={prefs.plan !== "free"}
            onGetPlan={() => setGetting({ plan: "plus" })}
            onLocked={(locked) =>
              setSite((s) =>
                s.published?.live
                  ? { ...s, published: { ...s.published, live: { ...s.published.live, locked: locked || undefined } } }
                  : s
              )
            }
            unsaved={!prefs.autosave && (!projectId || changed)}
            onClose={() => setShowPublish(false)}
          />
        )}

        {showPreview && (
          <PreviewOverlay
            site={site}
            startSlug={activePage?.slug}
            onClose={() => setShowPreview(false)}
          />
        )}

        {!showStart && (
        <>
        {/* Toolbar: what's needed all the time. The rest is behind the dots. */}
        <header className="flex items-center gap-1 whitespace-nowrap border-b border-slate-200 bg-white px-2 py-2 sm:gap-2 sm:px-3">
          <Tip label="Home: your sites, and new ones">
            <button
              onClick={goHome}
              aria-label="Home"
              className="flex shrink-0 items-center gap-1.5 rounded-md p-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 sm:py-1 sm:pl-1 sm:pr-2"
            >
              <Logo size={24} />
              <span className="hidden sm:inline">Home</span>
            </button>
          </Tip>
          <span className="hidden h-5 w-px shrink-0 bg-slate-200 sm:block" />
          <input
            autoComplete="off"
            value={site.title}
            onChange={(e) => setSite((s) => ({ ...s, title: e.target.value }))}
            className="w-0 min-w-0 flex-1 text-ellipsis rounded-md border border-transparent px-1 py-1 text-sm font-medium hover:border-slate-200 focus:border-indigo-500 focus:outline-none sm:w-32 sm:flex-none sm:px-2 lg:w-44"
            aria-label="Site title"
          />
          <Tip
            label={
              changed
                ? "Auto-save is off. Click to save your changes"
                : !projectId
                  ? "Save it, so it's there on the home page"
                  : prefs.autosave
                    ? "Saved as you work"
                    : "No changes since you saved"
            }
          >
            <button
              onClick={saveToApp}
              // On a phone it's in the menu instead, unless something's wrong.
              className={`shrink-0 rounded-md px-1.5 py-1 text-xs transition hover:bg-slate-100 ${
                saveState === "error" ? "" : "max-sm:hidden"
              } ${
                saveState === "error"
                  ? "text-rose-600"
                  : saveState === "saved"
                    ? "text-emerald-700"
                    : "text-slate-400"
              }`}
            >
              {saveState === "error" ? "No space" : projectId && !changed ? "Saved" : "Not saved"}
            </button>
          </Tip>

          <div className="ml-auto flex shrink-0 items-center gap-1">
            <ToolbarIcon title="Undo" keys="⌘Z" disabled={!undoTo} onClick={() => step(false)}>
              <TurnArrow />
            </ToolbarIcon>
            <ToolbarIcon title="Redo" keys="⌘Y" disabled={!redoTo} onClick={() => step(true)}>
              <TurnArrow forward />
            </ToolbarIcon>
            {/* On a phone it's that size already. */}
            <span className="hidden md:block">
              <ToolbarIcon
                title="Phone size"
                pressed={device === "mobile"}
                onClick={() => setDevice((d) => (d === "mobile" ? "desktop" : "mobile"))}
              >
                <Phone />
              </ToolbarIcon>
            </span>
          </div>
          <span className="hidden h-5 w-px shrink-0 bg-slate-200 sm:block" />
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              onClick={() => setShowPreview(true)}
              aria-label="Preview"
              className="rounded-md px-2 py-1.5 text-[13px] font-medium text-slate-700 transition hover:bg-slate-100 sm:px-3"
            >
              <Eye />
              <span className="hidden sm:inline">Preview</span>
            </button>
            <button
              onClick={() => setShowPublish(true)}
              className={`rounded-md border px-3 py-1.5 text-[13px] font-semibold transition sm:px-3.5 ${
                liveAddress
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-300"
                  : "border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700"
              }`}
            >
              {liveAddress ? "Published" : "Publish"}
            </button>
            <Menu
              label="More"
              dot={unreadHere > 0 || !!account.syncError}
              items={[
                {
                  label: "Save",
                  hint: (
                    <>
                      <span className="max-sm:hidden">⌘S</span>
                      <span className="sm:hidden">{projectId && !changed ? "Saved" : "Not saved"}</span>
                    </>
                  ),
                  onClick: saveToApp,
                },
                { label: "Save a copy", onClick: saveCopy },
                { label: "Download as a file", onClick: download },
                { label: "Open a file", onClick: () => fileInput.current?.click() },
                "line",
                ...(user
                  ? [{ label: "Messages", badge: unreadHere, onClick: () => setShowInbox(true) }]
                  : []),
                { label: "Older versions", onClick: () => setShowVersions(true) },
                { label: "Visitors", onClick: () => setShowVisitors(true) },
                { label: "Work together", onClick: () => setSharing("join") },
                ...(owner ? [] : [{ label: "Hand it over", onClick: () => setSharing("hand") }]),
                { label: "Settings", onClick: () => setShowSettings(true) },
                ...(canInstall ? [{ label: "Install the app", onClick: askInstall }] : []),
                ...(account.status === "asking"
                  ? []
                  : user
                    ? [{ label: "Your account", onClick: () => setShowAccount(true) }]
                    : [{ label: "Sign in", onClick: signIn }]),
              ]}
            />
          </div>
        </header>

        {/* Side by side when there's room. Under 1024px only one panel is up at a
            time, chosen from the bar at the bottom: beside the page on a tablet,
            under it on a phone, so what's being changed stays in sight. */}
        <div className="flex min-h-0 flex-1 max-md:flex-col">
          {/* Left: pages, palette, layers */}
          <aside
            className={`flex w-60 shrink-0 flex-col overflow-y-auto overscroll-contain border-r border-slate-200 bg-white ${SHEET} ${
              sheet === "pages" || sheet === "add" ? "" : "max-lg:hidden"
            }`}
          >
            <SheetBar title={sheet === "add" ? "Add" : "Pages"} onClose={() => setSheet(null)} />
            <Section className={sheet === "add" ? "max-lg:hidden" : ""} title={`Pages (${site.pages.length})`}>
              <div className="flex flex-col gap-1">
                {site.pages.map((page, i) => (
                  <div
                    key={page.id}
                    draggable={renamingId !== page.id}
                    onDragStart={() => setPageDragIndex(i)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (pageDragIndex !== null && pageDragIndex !== i) movePage(pageDragIndex, i);
                      setPageDragIndex(null);
                    }}
                    onDragEnd={() => setPageDragIndex(null)}
                    onClick={() => {
                      setActivePageId(page.id);
                      setSelectedId(null);
                    }}
                    onDoubleClick={() => setRenamingId(page.id)}
                    className={`group flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs transition ${
                      activePage?.id === page.id
                        ? "border-indigo-500 bg-indigo-50 text-indigo-900"
                        : "border-transparent hover:bg-slate-50"
                    } ${pageDragIndex === i ? "opacity-40" : ""}`}
                  >
                    {renamingId === page.id ? (
                      <input
            autoComplete="off"
                        autoFocus
                        data-native-undo
                        defaultValue={page.name}
                        onBlur={(e) => {
                          setSite((s) => renamePage(s, page.id, e.target.value));
                          setRenamingId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") e.currentTarget.blur();
                          if (e.key === "Escape") setRenamingId(null);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full rounded border border-indigo-400 px-1 py-0.5 text-xs outline-none"
                      />
                    ) : (
                      <>
                        <span className="text-slate-400">▤</span>
                        <span className="flex-1 truncate font-medium">{page.name}</span>
                        <span className="hidden gap-0.5 group-hover:flex pointer-coarse:flex">
                          <IconBtn
                            title="Rename"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenamingId(page.id);
                            }}
                          >
                            ✎
                          </IconBtn>
                          <IconBtn
                            title="Duplicate page"
                            onClick={(e) => {
                              e.stopPropagation();
                              duplicatePage(page.id);
                            }}
                          >
                            ⧉
                          </IconBtn>
                          {site.pages.length > 1 && (
                            <IconBtn
                              title="Delete page"
                              danger
                              onClick={(e) => {
                                e.stopPropagation();
                                deletePage(page.id);
                              }}
                            >
                              ✕
                            </IconBtn>
                          )}
                        </span>
                      </>
                    )}
                  </div>
                ))}
              </div>

              <button
                onClick={addPage}
                className="mt-1.5 w-full rounded-md border border-dashed border-slate-300 py-1.5 text-xs font-medium text-slate-600 transition hover:border-indigo-400 hover:text-indigo-600"
              >
                + Add page
              </button>

              {site.pages.length > 1 && (
                <label className="mt-2 flex cursor-pointer items-center gap-2 text-[11px] text-slate-600">
                  <input
            autoComplete="off"
                    type="checkbox"
                    checked={site.nav}
                    onChange={(e) => setSite((s) => ({ ...s, nav: e.target.checked }))}
                    className="accent-indigo-600"
                  />
                  Show navigation bar
                </label>
              )}
            </Section>

            <Section className={sheet === "add" ? "" : "max-lg:hidden"} title="Add a block">
              <div className="grid grid-cols-2 gap-1.5 max-md:grid-cols-3">
                {BLOCK_ORDER.map((type) => (
                  <Tip key={type} label={`${BLOCKS[type].description} — click to add, or drag onto the page`}>
                    <button
                      {...paletteHandlers(type)}
                      className="flex flex-col items-start lg:touch-none gap-0.5 rounded-md border border-slate-200 px-2 py-1.5 text-left transition hover:border-indigo-400 hover:bg-indigo-50"
                    >
                      <span className="text-base leading-none text-indigo-600">
                        {BLOCKS[type].icon}
                      </span>
                      <span className="text-[11px] font-medium text-slate-700">
                        {BLOCKS[type].name}
                      </span>
                    </button>
                  </Tip>
                ))}
              </div>
            </Section>

            <Section className={sheet === "add" ? "max-lg:hidden" : ""} title={`${activePage?.name ?? "Page"} — blocks (${blocks.length})`}>
              <div className="flex flex-col gap-1">
                {blocks.map((block, i) => (
                  <div
                    key={block.id}
                    draggable
                    onDragStart={() => setDragIndex(i)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex !== null && dragIndex !== i) moveBlock(dragIndex, i);
                      setDragIndex(null);
                    }}
                    onDragEnd={() => setDragIndex(null)}
                    onClick={() => {
                      setSelectedId(block.id);
                      setTab("block");
                      if (sheet) setSheet("side");
                    }}
                    className={`group flex cursor-grab items-center gap-2 rounded-md border px-2 py-1.5 text-xs transition ${
                      selectedId === block.id
                        ? "border-indigo-500 bg-indigo-50 text-indigo-900"
                        : "border-transparent hover:bg-slate-50"
                    } ${dragIndex === i ? "opacity-40" : ""}`}
                  >
                    <span className="text-slate-400">⋮⋮</span>
                    <span className="text-indigo-600">{blockDef(block.type).icon}</span>
                    <span className="flex-1 truncate font-medium">{blockLabel(block)}</span>
                    <span className="hidden gap-0.5 group-hover:flex pointer-coarse:flex">
                      <IconBtn
                        title="Duplicate"
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateBlock(block.id);
                        }}
                      >
                        ⧉
                      </IconBtn>
                      <IconBtn
                        title="Delete"
                        danger
                        onClick={(e) => {
                          e.stopPropagation();
                          askRemoveBlock(block);
                        }}
                      >
                        ✕
                      </IconBtn>
                    </span>
                  </div>
                ))}
                {blocks.length === 0 && (
                  <p className="px-1 py-4 text-center text-xs text-slate-400">
                    Empty page — add a block above.
                  </p>
                )}
              </div>
            </Section>
          </aside>

          {/* Middle: live preview */}
          <main className="min-h-0 min-w-0 flex-1 overflow-auto bg-slate-200 md:p-4 lg:p-6">
            <div
              className="mx-auto h-full bg-white shadow-lg ring-1 md:rounded-xl ring-slate-300/60 transition-all"
              style={{ maxWidth: device === "mobile" ? 390 : 1200 }}
            >
              {selection?.active &&
                selection.rich &&
                !draggingInFrame &&
                !showPreview &&
                !showStart &&
                !showPublish && (
                <FormatBar
                  selection={selection}
                  pages={site.pages.map((p) => ({ name: p.name, slug: p.slug }))}
                  inheritedFontLabel={`Theme font (${
                    FONT_OPTIONS.find((o) => o.value === site.theme.font)?.label ?? "Sans"
                  })`}
                  inheritedSizeLabel={
                    Number(selected?.props.size) > 0
                      ? `Block size (${Number(selected?.props.size)} px)`
                      : "Automatic size"
                  }
                  onCommand={sendCommand}
                />
              )}
              {previewDoc && <PreviewFrame doc={previewDoc} frame={previewFrame} />}
            </div>
          </main>

          {/* Right: inspector */}
          <aside
            className={`flex w-72 shrink-0 flex-col border-l border-slate-200 bg-white ${SHEET} ${
              sheet === "side" ? "" : "max-lg:hidden"
            }`}
          >
            <SheetBar
              title={tab === "block" ? "Block" : tab === "theme" ? "Theme" : "Blocky"}
              onClose={() => setSheet(null)}
            />
            <div className="flex border-b border-slate-200 max-lg:hidden">
              {(["block", "theme", "blocky"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 py-2 text-xs font-semibold transition ${
                    tab === t
                      ? "border-indigo-600 text-indigo-700"
                      : "border-transparent text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {t === "blocky" && <BlockyFace size={16} />}
                  {t === "block" ? "Block" : t === "theme" ? "Theme" : "Blocky"}
                </button>
              ))}
            </div>

            {/* Hidden rather than taken away: clicking a block goes to its own tab,
                and that shouldn't end the conversation. */}
            <div className={tab === "blocky" ? "min-h-0 flex-1" : "hidden"}>
              <BlockyChat
                key={opened}
                site={site}
                pageId={activePage?.id ?? ""}
                selected={selected}
                published={!!live || Object.values(site.published ?? {}).some((p) => !p.down)}
                onRevised={setSite}
                onShow={showBlock}
                onPage={(id) => {
                  setActivePageId(id);
                  setSelectedId(null);
                }}
                onOpen={openWindow}
              />
            </div>
            <div className={tab === "blocky" ? "hidden" : "flex-1 overflow-y-auto p-3.5"}>
              {tab === "theme" ? (
                <>
                  <div className="mb-4 border-b border-slate-100 pb-4">
                    {site.logo || prefs.plan !== "free" ? (
                      <>
                        <FieldList
                          fields={site.logo && !site.logoHidden ? [...LOGO_FIELD, ...LOGO_SIZE] : LOGO_FIELD}
                          values={{ ...site, logoHeight: site.logoHeight ?? LOGO_HEIGHT }}
                          onChange={(key, value) => setSite((s) => ({ ...s, [key]: value || undefined }))}
                        />
                        {site.logo && (
                          <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                            <input
                              type="checkbox"
                              autoComplete="off"
                              checked={!site.logoHidden}
                              onChange={(e) => {
                                const logoHidden = !e.target.checked || undefined;
                                setSite((s) => ({ ...s, logoHidden }));
                              }}
                              className="accent-indigo-600"
                            />
                            Show it at the top of the pages
                          </label>
                        )}
                        {site.logo && !site.logoHidden && (
                          <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                            <input
                              type="checkbox"
                              autoComplete="off"
                              checked={!!site.logoName}
                              onChange={(e) => {
                                const logoName = e.target.checked || undefined;
                                setSite((s) => ({ ...s, logoName }));
                              }}
                              className="accent-indigo-600"
                            />
                            Show the site&apos;s name next to it
                          </label>
                        )}
                        <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                          {site.logoHidden
                            ? "Only in the browser tab now, unless Settings has an emoji for that."
                            : "Goes at the top of every page, and in the browser tab unless Settings has an emoji for that."}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="flex items-center gap-2 text-xs font-medium text-slate-600">
                          Your logo
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                            Plus
                          </span>
                        </p>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                          Put it at the top of every page and in the browser tab. Plus is free for now.
                        </p>
                        <button
                          onClick={() => setGetting({ plan: "plus" })}
                          className="mt-2.5 w-full rounded-md bg-indigo-600 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
                        >
                          Get Plus
                        </button>
                      </>
                    )}
                    {/* The name is only in the menu, and a logo takes its place there. */}
                    {site.nav && site.pages.length > 1 && (!site.logo || site.logoHidden) && (
                      <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          autoComplete="off"
                          checked={!site.nameHidden}
                          onChange={(e) => {
                            const nameHidden = !e.target.checked || undefined;
                            setSite((s) => ({ ...s, nameHidden }));
                          }}
                          className="accent-indigo-600"
                        />
                        Show the site&apos;s name in the menu
                      </label>
                    )}
                  </div>
                  <div className="mb-4 border-b border-slate-100 pb-4">
                    <FieldList
                      fields={NIGHT_FIELD}
                      values={{ night: night ?? "" }}
                      onChange={(_, value) =>
                        setSite((s) => ({
                          ...s,
                          night: value === "auto" ? true : ((value || undefined) as Site["night"]),
                        }))
                      }
                    />
                    {night && (
                      <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                        {nightOf(site)
                          ? `${NIGHT_HELP[night]} Words you've coloured yourself keep their colour, so check they can still be read.`
                          : "Your page background is dark already, so this does nothing until it's a light one."}
                      </p>
                    )}
                  </div>
                  <FieldList
                    fields={THEME_FIELDS}
                    values={site.theme as unknown as Record<string, unknown>}
                    onChange={(key, value) =>
                      setSite((s) => ({ ...s, theme: { ...s.theme, [key]: value } }))
                    }
                  />
                </>
              ) : selected ? (
                <>
                  {/* The selected block's own controls, so you never have to go
                      hunting in the page list to move or delete it. */}
                  <div className="mb-3 border-b border-slate-100 pb-2.5">
                    <div className="flex items-center gap-2">
                      <span className="text-indigo-600">{blockDef(selected.type).icon}</span>
                      <span className="text-sm font-semibold">{blockDef(selected.type).name}</span>
                    </div>
                    <div className="mt-2 flex gap-1">
                      <ActionBtn
                        title="Move up"
                        disabled={selectedIndex <= 0 || selectedIndex >= aboveFooter(blocks)}
                        onClick={() => moveBlock(selectedIndex, selectedIndex - 1)}
                      >
                        ↑ Up
                      </ActionBtn>
                      <ActionBtn
                        title="Move down"
                        disabled={selectedIndex >= aboveFooter(blocks) - 1}
                        onClick={() => moveBlock(selectedIndex, selectedIndex + 1)}
                      >
                        ↓ Down
                      </ActionBtn>
                      <ActionBtn title="Duplicate (⌘D)" onClick={() => duplicateBlock(selected.id)}>
                        ⧉ Copy
                      </ActionBtn>
                      <ActionBtn danger title="Delete (⌫)" onClick={() => askRemoveBlock(selected)}>
                        ✕ Delete
                      </ActionBtn>
                    </div>
                  </div>
                  {reachesOwner(selected) && (
                    <FormStatus
                      stars={selected.type === "review"}
                      connected={!!site.inbox && !loose}
                      elsewhere={inboxElsewhere}
                      owner={owner}
                      signedIn={!!user}
                      available={account.available}
                      onSignIn={signIn}
                      onTakeOver={connectForm}
                    />
                  )}
                  <SetLinkContext.Provider value={setLink}>
                    {/* Afresh for each block, or one's half-typed address would show on the next. */}
                    <FieldList
                      key={selected.id}
                      fields={blockDef(selected.type).fields}
                      values={selected.props}
                      onChange={updateProp}
                    />
                  </SetLinkContext.Provider>
                </>
              ) : (
                <p className="py-8 text-center text-xs leading-relaxed text-slate-400">
                  <span className="pointer-coarse:hidden">Click</span>
                  <span className="hidden pointer-coarse:inline">Tap</span> a block in the preview
                  <br />
                  to edit it.
                </p>
              )}
            </div>

            {/* Always says where the site stands, so the corner is never a
                blank space you have to guess about. */}
            <footer className="border-t border-slate-200 bg-slate-50 px-3 py-2.5 max-lg:hidden">
              {liveAddress ? (
                <>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        reachable === "online"
                          ? "bg-emerald-500"
                          : reachable === "offline"
                            ? "bg-rose-500"
                            : "bg-slate-300"
                      }`}
                    />
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      {reachable === "online"
                        ? "Online at"
                        : reachable === "offline"
                          ? "Not answering"
                          : "Checking…"}
                    </span>
                    {liveId && liveStatus !== "idle" && (
                      <span
                        className={`text-[10px] ${
                          liveStatus === "error" ? "text-rose-500" : "text-slate-400"
                        }`}
                      >
                        {liveStatus === "saving"
                          ? "· updating…"
                          : liveStatus === "saved"
                            ? "· up to date"
                            : "· couldn't update"}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    <a
                      href={liveAddress.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={liveAddress.url}
                      className="min-w-0 flex-1 truncate font-mono text-[11px] text-indigo-700 hover:underline"
                    >
                      {liveAddress.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                    </a>
                    <Tip label="Copy the address">
                      <button
                        onClick={async () => {
                          if (await copyText(liveAddress.url)) {
                            setLinkCopied(true);
                            window.setTimeout(() => setLinkCopied(false), 1600);
                          }
                        }}
                        className="shrink-0 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 transition hover:bg-slate-100"
                      >
                        {linkCopied ? "Copied ✓" : "Copy"}
                      </button>
                    </Tip>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300" />
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Not published
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    <button
                      onClick={() => setShowPublish(true)}
                      className="flex-1 rounded border border-slate-300 bg-white px-1.5 py-1 text-[10px] font-medium text-indigo-700 transition hover:bg-slate-100"
                    >
                      Publish
                    </button>
                  </div>
                </>
              )}
            </footer>
          </aside>
        </div>

        <nav aria-label="Panels" className="flex shrink-0 border-t border-slate-200 bg-white lg:hidden">
          {(
            [
              ["pages", "Pages"],
              ["add", "Add"],
              ["block", "Block"],
              ["theme", "Theme"],
              ["blocky", "Blocky"],
            ] as const
          ).map(([name, label]) => {
            const ofSide = name !== "pages" && name !== "add";
            const open = ofSide ? sheet === "side" && tab === name : sheet === name;
            return (
              <button
                key={name}
                aria-expanded={open}
                // The one that's up goes away again, to see the whole page.
                onClick={() => {
                  if (ofSide) setTab(name);
                  setSheet(open ? null : ofSide ? "side" : name);
                }}
                className={`relative flex min-w-0 flex-1 flex-col items-center gap-0.5 pb-1.5 pt-2 text-[11px] font-medium transition ${
                  open ? "bg-indigo-50 text-indigo-700" : "text-slate-600"
                }`}
              >
                {name === "blocky" ? <BlockyFace size={20} /> : <PanelIcon name={name} />}
                {label}
                {name === "block" && selected && !open && (
                  <span className="absolute left-1/2 top-1.5 ml-2 h-2 w-2 rounded-full bg-indigo-600" />
                )}
              </button>
            );
          })}
        </nav>
        </>
        )}
      </div>
      </InlineSyncContext.Provider>
      </GoToPageContext.Provider>
      </ThemeContext.Provider>
    </PagesContext.Provider>
  );
}

/** Says where a contact form's messages, or ratings, end up, before anybody relies on it. */
function FormStatus({
  stars,
  connected,
  elsewhere,
  owner,
  signedIn,
  available,
  onSignIn,
  onTakeOver,
}: {
  stars: boolean;
  connected: boolean;
  elsewhere: boolean;
  /** Whose site it is, when it's somebody else's. Its messages are theirs too. */
  owner: string | null;
  signedIn: boolean;
  available: boolean;
  onSignIn: () => void;
  onTakeOver: () => void;
}) {
  const good = (connected && (!elsewhere || !!owner)) || (stars && !owner && !connected && !signedIn && available);
  const words = owner
    ? connected
      ? `Connected. What people send from here goes to ${owner}.`
      : `It can't send anything until ${owner} has opened the site.`
    : elsewhere
    ? "What people send from here goes to somebody else's account."
    : connected
      ? "Connected. They turn up under Messages, on the home page."
      : signedIn
        ? "Connecting this form to your account…"
        : available && stars
          ? "The stars work as they are. To read what people write with them, sign in."
          : available
          ? "Sign in to get the messages people send. Until then this form can't send anything."
          : "This form needs an account to send to, and those aren't switched on here.";
  const button = owner ? null : elsewhere && signedIn ? "Send them to me" : !connected && !signedIn && available ? "Sign in with Google" : null;
  return (
    <div
      className={`mb-3.5 rounded-md border p-2.5 text-[11px] leading-relaxed ${
        good
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : "border-amber-200 bg-amber-50 text-amber-900"
      }`}
    >
      {words}
      {button && (
        <button
          onClick={elsewhere ? onTakeOver : onSignIn}
          className="mt-1.5 block font-semibold text-indigo-700 hover:underline"
        >
          {button}
        </button>
      )}
    </div>
  );
}

function blockLabel(block: Block): string {
  const p = block.props;
  const text = richToText(p.heading ?? p.text ?? p.title ?? p.caption ?? p.alt ?? "");
  const trimmed = text.split("\n")[0].slice(0, 20);
  return trimmed || blockDef(block.type).name;
}

/** A side panel where there's no room for sides: the lower half of a phone. */
const SHEET = "max-md:order-last max-md:h-[55%] max-md:w-full max-md:border-x-0 max-md:border-t";

/** The top of a panel that can be put away. On a wide screen they're always there, so it isn't. */
function SheetBar({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="sticky top-0 z-10 flex shrink-0 items-center justify-between border-b border-slate-200 bg-white py-0.5 pl-3 pr-1 lg:hidden">
      <span className="text-sm font-semibold">{title}</span>
      <button
        onClick={onClose}
        aria-label={`Close ${title}`}
        className="grid h-10 w-11 place-items-center rounded-md text-slate-600 transition hover:bg-slate-100"
      >
        <svg viewBox="0 0 16 16" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
          <path d="m3.5 3.5 9 9M12.5 3.5l-9 9" />
        </svg>
      </button>
    </div>
  );
}

function Section({
  title,
  className = "",
  children,
}: {
  title: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`border-b border-slate-100 p-3 ${className}`}>
      <h2 className="mb-2 truncate text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        {title}
      </h2>
      {children}
    </div>
  );
}

/** Drawn rather than typed: the arrow characters are unreadable in some fonts. */
function TurnArrow({ forward }: { forward?: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className={`h-4 w-4 ${forward ? "-scale-x-100" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5.5 3 2.5 6l3 3M2.5 6h7a3.75 3.75 0 0 1 0 7.5H6" />
    </svg>
  );
}

/** Stands in for the word "Preview" where there isn't room for it. */
function Eye() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="h-4.5 w-4.5 sm:hidden"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    >
      <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z" />
      <circle cx="8" cy="8" r="2" />
    </svg>
  );
}

const PANEL_ICONS = {
  pages: "M5 2.5h5.5L14 6v9.5H5zM10.5 2.5V6H14M3 5v12.5h8.5",
  add: "M10 4v12M4 10h12",
  block: "M3.5 4.5h13v11h-13zM3.5 8.5h13",
  theme: "M10 3.5c3 3.3 4.5 5.6 4.5 7.8a4.5 4.5 0 0 1-9 0c0-2.2 1.5-4.5 4.5-7.8Z",
};

function PanelIcon({ name }: { name: keyof typeof PANEL_ICONS }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PANEL_ICONS[name]} />
    </svg>
  );
}

function Phone() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    >
      <rect x="4" y="1.75" width="8" height="12.5" rx="1.75" />
      <path d="M7.25 11.75h1.5" />
    </svg>
  );
}

function ToolbarIcon({
  children,
  onClick,
  title,
  keys,
  pressed,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
  /** The shortcut for it, if it has one. */
  keys?: string;
  /** For one that stays on: whether it is. */
  pressed?: boolean;
  disabled?: boolean;
}) {
  return (
    <Tip label={keys ? `${title} (${keys})` : title}>
      <button
        onClick={onClick}
        disabled={disabled}
        aria-label={title}
        aria-pressed={pressed}
        className={`grid h-8 w-8 place-items-center rounded-md transition hover:bg-slate-100 pointer-coarse:h-9 disabled:cursor-not-allowed disabled:opacity-30 ${
          pressed ? "bg-indigo-50 text-indigo-700" : "text-slate-600"
        }`}
      >
        {children}
      </button>
    </Tip>
  );
}

function ActionBtn({
  children,
  onClick,
  title,
  disabled,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <Tip label={title}>
      <button
        onClick={onClick}
        disabled={disabled}
        className={`flex-1 rounded border px-1 py-1 text-[10px] font-medium transition pointer-coarse:py-2.5 pointer-coarse:text-xs disabled:cursor-not-allowed disabled:opacity-30 ${
          danger
            ? "border-rose-200 text-rose-600 hover:bg-rose-50"
            : "border-slate-200 text-slate-600 hover:bg-slate-50"
        }`}
      >
        {children}
      </button>
    </Tip>
  );
}

function IconBtn({
  children,
  onClick,
  title,
  danger,
}: {
  children: React.ReactNode;
  onClick: (e: React.MouseEvent) => void;
  title: string;
  danger?: boolean;
}) {
  return (
    <Tip label={title}>
      <button
        onClick={onClick}
        className={`grid h-4 w-4 place-items-center rounded text-[10px] pointer-coarse:h-8 pointer-coarse:w-8 pointer-coarse:text-sm ${
          danger ? "text-rose-500 hover:bg-rose-100" : "text-slate-500 hover:bg-slate-200"
        }`}
      >
        {children}
      </button>
    </Tip>
  );
}
