"use client";

import { useEffect, useState } from "react";
import { fetchVisits, recallKey, type Visits } from "@/lib/liveClient";
import { addressOf } from "@/lib/published";
import type { Site } from "@/lib/types";
import type { VisitDay, VisitSource } from "@/lib/visitStore";
import Modal from "./Modal";
import ModalWords from "./ModalWords";

/** The days are the server's, so they're read as they're written, not moved to this time zone. */
const dayName = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  });

const people = (n: number) => `${n.toLocaleString("en")} ${n === 1 ? "visitor" : "visitors"}`;

/** How many people have been to the open site. */
export default function VisitorsDialog({
  site,
  owner,
  hasPlan,
  onGetPlan,
  onPublish,
  onClose,
}: {
  site: Site;
  /** Whose site it is, when it's somebody else's. */
  owner: string | null;
  hasPlan: boolean;
  onGetPlan: () => void;
  onPublish: () => void;
  onClose: () => void;
}) {
  const { own, live } = addressOf(site);
  let inside;
  if (owner) {
    inside = <ModalWords title={`Only ${owner} can see these`} text="Visitors are shown to the person whose site it is." />;
  } else if (!hasPlan) {
    inside = (
      <ModalWords
        title="See how many people visit"
        text="How many people came each day for the last 30 days, and where they came from. It's part of Plus, which is free for now."
        button="Get Plus"
        onClick={onGetPlan}
      />
    );
  } else if (!live?.id) {
    inside = own ? (
      <ModalWords
        title="Visitors can't be counted at this link"
        text="Only pages on a Sitebuilder link are counted. This site is on an address of your own, so look for the numbers there."
      />
    ) : (
      <ModalWords
        title="It isn't online yet"
        text="Publish the site, and the people who open it are counted from then on."
        button="Publish"
        onClick={onPublish}
      />
    );
  } else if (!recallKey(live.id)) {
    inside = (
      <ModalWords
        title="It was published from another browser"
        text="So its visitors can only be seen there. Signing in to the account it was made with brings them here."
      />
    );
  } else {
    inside = <Numbers key={live.id} id={live.id} />;
  }
  return (
    <Modal title="Visitors" wide onClose={onClose}>
      {inside}
    </Modal>
  );
}

function Numbers({ id }: { id: string }) {
  const [visits, setVisits] = useState<Visits | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let gone = false;
    fetchVisits(id).then(
      (found) => {
        if (!gone) setVisits(found);
      },
      (e) => {
        if (!gone) setError(e instanceof Error ? e.message : "Couldn't get the numbers.");
      }
    );
    return () => {
      gone = true;
    };
  }, [id, tries]);

  if (error) {
    return (
      <ModalWords
        title="The numbers didn't come through"
        text={error}
        button="Try again"
        onClick={() => {
          setError(null);
          setTries((n) => n + 1);
        }}
      />
    );
  }
  if (!visits) return <p className="px-6 py-20 text-center text-[13px] text-slate-500">Counting…</p>;

  const { days, sources } = visits;
  const sum = (list: VisitDay[]) => list.reduce((n, day) => n + day.visitors, 0);
  const all = sum(days);
  return (
    <div className="p-5">
      <dl className="grid grid-cols-3 gap-3">
        {(
          [
            ["Today", days[days.length - 1].visitors],
            ["Last 7 days", sum(days.slice(-7))],
            [`Last ${days.length} days`, all],
          ] as const
        ).map(([label, count]) => (
          <div key={label} className="rounded-lg border border-slate-200 px-3.5 py-3">
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="mt-0.5 text-2xl font-semibold tracking-tight text-slate-900">
              {count.toLocaleString("en")}
            </dd>
          </div>
        ))}
      </dl>
      {all === 0 ? (
        <p className="mt-5 rounded-lg bg-slate-50 px-4 py-8 text-center text-[13px] leading-relaxed text-slate-600">
          Nobody has been yet. Send somebody the link, and they&apos;ll show up here.
        </p>
      ) : (
        <>
          <Chart days={days} />
          {sources.length > 0 && (
            <div className="mt-6 grid gap-x-6 gap-y-5 sm:grid-cols-3">
              <Sources title="Came from" kind="from" sources={sources} />
              <Sources title="Looked at it on" kind="device" sources={sources} />
              <Sources title="Country" kind="country" sources={sources} />
            </div>
          )}
        </>
      )}
      <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
        Each person counts once a day, so someone who comes back tomorrow counts again. Search
        engines aren&apos;t counted, and neither are you when you open the page from here. Most
        apps don&apos;t say where somebody came from, so those are under &ldquo;The link itself&rdquo;. Nothing
        is put on your visitors&apos; computers to do this.
      </p>
    </div>
  );
}

const KNOWN: Record<string, string> = {
  "": "The link itself",
  other: "Other places",
  "t.co": "X",
  "x.com": "X",
  "youtu.be": "YouTube",
  phone: "Phone",
  tablet: "Tablet",
  computer: "Computer",
};
const BIG = /^(?:.+\.)?(google|bing|duckduckgo|facebook|instagram|linkedin|pinterest|reddit|tiktok|youtube|whatsapp)\.[a-z.]+$/;
const SPELT: Record<string, string> = {
  duckduckgo: "DuckDuckGo",
  linkedin: "LinkedIn",
  tiktok: "TikTok",
  youtube: "YouTube",
  whatsapp: "WhatsApp",
};

function nameOf({ kind, name }: VisitSource): string {
  if (kind === "country") {
    try {
      return new Intl.DisplayNames("en", { type: "region" }).of(name) ?? name;
    } catch {
      return name;
    }
  }
  const big = kind === "from" && name.match(BIG)?.[1];
  if (big) return SPELT[big] ?? big[0].toUpperCase() + big.slice(1);
  return KNOWN[name] ?? name;
}

const MOST = 5;

/** The few that matter, the rest added up, and how each compares. */
function Sources({ title, kind, sources }: { title: string; kind: VisitSource["kind"]; sources: VisitSource[] }) {
  // Two addresses can be one place: google.com and google.ro.
  const by = new Map<string, number>();
  for (const source of sources) {
    if (source.kind !== kind) continue;
    const name = nameOf(source);
    by.set(name, (by.get(name) ?? 0) + source.visitors);
  }
  if (!by.size) return null;
  const all = [...by].sort((a, b) => b[1] - a[1]);
  const rest = all.slice(MOST);
  const shown = all.slice(0, MOST);
  if (rest.length) shown.push([`${rest.length} more`, rest.reduce((n, [, count]) => n + count, 0)]);
  const most = Math.max(...shown.map(([, count]) => count));
  return (
    <section>
      <h3 className="text-[13px] font-medium text-slate-900">{title}</h3>
      <ul className="mt-2 flex flex-col gap-2">
        {shown.map(([name, count]) => (
          <li key={name} className="text-xs">
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-slate-600">{name}</span>
              <span className="font-medium text-slate-900">{count.toLocaleString("en")}</span>
            </span>
            <span className="sb-bar mt-1 block h-1 rounded-full" style={{ width: `${(count / most) * 100}%` }} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A round number at or above the busiest day, that halves into a whole one. */
function topOf(most: number): number {
  const size = 10 ** Math.floor(Math.log10(Math.max(most, 1)));
  const top = [1, 2, 4, 6, 8, 10].map((n) => n * size).find((n) => n >= most)!;
  return Math.max(2, top);
}

function Chart({ days }: { days: VisitDay[] }) {
  const [at, setAt] = useState<number | null>(null);
  const top = topOf(Math.max(...days.map((day) => day.visitors)));
  const shown = at === null ? null : days[at];

  return (
    <figure className="mt-5">
      {/* Always a line high, so nothing moves as the pointer does. */}
      <figcaption className="flex h-5 items-baseline justify-between gap-3 text-[13px]">
        <span className="font-medium text-slate-900">{shown ? dayName(shown.day) : "Visitors each day"}</span>
        {shown && (
          <span className="text-slate-600">
            <strong className="font-semibold text-slate-900">{people(shown.visitors)}</strong>
            {shown.views > shown.visitors && `, opened ${shown.views.toLocaleString("en")} times`}
          </span>
        )}
      </figcaption>
      <div className="mt-3 flex gap-2" aria-hidden="true">
        <div className="flex h-40 flex-col justify-between text-right text-[11px] leading-none text-slate-500">
          {[top, top / 2, 0].map((n) => (
            <span key={n} className="-my-[5px]">
              {n.toLocaleString("en")}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-40" onPointerLeave={() => setAt(null)}>
            {[0, 50, 100].map((y) => (
              <div key={y} className="absolute inset-x-0 border-t border-slate-200" style={{ top: `${y}%` }} />
            ))}
            <div className="absolute inset-0 flex">
              {days.map((day, i) => (
                // The whole column answers the pointer: a quiet day's bar is too small to hit.
                <div
                  key={day.day}
                  data-day={day.day}
                  onPointerEnter={() => setAt(i)}
                  onPointerDown={() => setAt(i)}
                  className={`flex h-full flex-1 items-end px-px ${at === i ? "bg-slate-100" : ""}`}
                >
                  <div
                    className="sb-bar w-full rounded-t"
                    style={{ height: `${(day.visitors / top) * 100}%`, minHeight: day.visitors ? 3 : 0 }}
                  />
                </div>
              ))}
            </div>
          </div>
          <div className="mt-2 flex justify-between text-[11px] text-slate-500">
            <span>{dayName(days[0].day)}</span>
            <span>Today</span>
          </div>
        </div>
      </div>
      <table className="sr-only">
        <caption>Visitors each day</caption>
        <tbody>
          {days.map((day) => (
            <tr key={day.day}>
              <th scope="row">{dayName(day.day)}</th>
              <td>{people(day.visitors)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
