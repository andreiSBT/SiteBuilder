"use client";

import { useEffect, useState } from "react";
import { fetchVisits, recallKey } from "@/lib/liveClient";
import { addressOf } from "@/lib/published";
import type { Site } from "@/lib/types";
import type { VisitDay } from "@/lib/visitStore";
import Modal from "./Modal";

const strong =
  "mt-5 rounded-md bg-indigo-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-indigo-700";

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
  hasPlan,
  onGetPlan,
  onPublish,
  onClose,
}: {
  site: Site;
  hasPlan: boolean;
  onGetPlan: () => void;
  onPublish: () => void;
  onClose: () => void;
}) {
  const { own, live } = addressOf(site);
  let inside;
  if (!hasPlan) {
    inside = (
      <Words
        title="See how many people visit"
        text="How many people came each day, for the last 30 days. It's part of Plus, which is free for now."
        button="Get Plus"
        onClick={onGetPlan}
      />
    );
  } else if (!live?.id) {
    inside = own ? (
      <Words
        title="Visitors can't be counted at this link"
        text="Only pages on a Sitebuilder link are counted. This site is on an address of your own, so look for the numbers there."
      />
    ) : (
      <Words
        title="It isn't online yet"
        text="Publish the site, and the people who open it are counted from then on."
        button="Publish"
        onClick={onPublish}
      />
    );
  } else if (!recallKey(live.id)) {
    inside = (
      <Words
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

function Words({
  title,
  text,
  button,
  onClick,
}: {
  title: string;
  text: string;
  button?: string;
  onClick?: () => void;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <p className="text-base font-semibold text-slate-900">{title}</p>
      <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-slate-500">{text}</p>
      {button && (
        <button onClick={onClick} className={strong}>
          {button}
        </button>
      )}
    </div>
  );
}

function Numbers({ id }: { id: string }) {
  const [days, setDays] = useState<VisitDay[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let gone = false;
    fetchVisits(id).then(
      (found) => {
        if (!gone) setDays(found);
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
      <Words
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
  if (!days) return <p className="px-6 py-20 text-center text-[13px] text-slate-500">Counting…</p>;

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
        <Chart days={days} />
      )}
      <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
        Each person counts once a day, so someone who comes back tomorrow counts again. Search
        engines aren&apos;t counted, and neither are you when you open the page from here. Nothing is
        put on your visitors&apos; computers to do this.
      </p>
    </div>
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
