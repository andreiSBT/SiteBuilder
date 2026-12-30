"use client";

import { useState } from "react";
import { useDialog } from "./Dialogs";

type Plan = {
  name: string;
  who: string;
  /** In euros. A year is paid as ten months. */
  monthly: number;
  includes: string[];
};

/**
 * Only for show so far: nothing charges anybody, and nothing checks a plan. So
 * Free lists what's really there today, and the other two are marked as coming.
 * The logo is the exception: it works for everybody until Plus can be bought,
 * and the Theme tab says so.
 */
const PLANS: Plan[] = [
  {
    name: "Free",
    who: "Make a site and put it online.",
    monthly: 0,
    includes: [
      "As many sites as you like",
      "Every block and template",
      "A short address for each site",
      "Contact form and messages",
      "Download your site as a file",
    ],
  },
  {
    name: "Plus",
    who: "For a site that has your own name on it.",
    monthly: 6,
    includes: [
      "Everything in Free",
      "Your own web address",
      "Your own logo on every page",
      "An email when somebody writes to you",
      "See how many people visit",
      "Older versions of your site, kept for 30 days",
    ],
  },
  {
    name: "Studio",
    who: "For people who make sites for other people.",
    monthly: 15,
    includes: [
      "Everything in Plus",
      "Work on a site together, up to five people",
      "Ten web addresses",
      "Hand a finished site over to a client",
      "Answers from a person within a day",
    ],
  },
];

const euros = (n: number) => `€${Number.isInteger(n) ? n : n.toFixed(2)}`;

export default function Pricing({ onStart }: { onStart: () => void }) {
  const [yearly, setYearly] = useState(false);
  const dialog = useDialog();

  return (
    <section id="pricing" className="scroll-mt-14 border-t border-slate-200">
      <div className="mx-auto max-w-6xl px-5 py-16">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Pricing</h2>
            <p className="mt-1 text-[15px] text-slate-500">
              Start free. The paid plans are on their way.
            </p>
          </div>
          <div className="flex gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label="How to pay">
            {[false, true].map((year) => (
              <button
                key={String(year)}
                onClick={() => setYearly(year)}
                aria-pressed={yearly === year}
                className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition ${
                  yearly === year ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {year ? "Yearly, 2 months free" : "Monthly"}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-8 grid gap-5 lg:grid-cols-3">
          {PLANS.map((plan) => {
            const free = plan.monthly === 0;
            const main = plan.name === "Plus";
            return (
              <div
                key={plan.name}
                className={`flex flex-col rounded-xl p-6 ${
                  main ? "sb-own-palette border border-indigo-600 bg-indigo-600 text-white" : "border border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-lg font-semibold">{plan.name}</h3>
                  {!free && (
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                        main ? "bg-indigo-700 text-white" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      Coming soon
                    </span>
                  )}
                </div>
                <p className={`mt-1.5 text-[15px] leading-relaxed ${main ? "text-indigo-100" : "text-slate-600"}`}>
                  {plan.who}
                </p>
                <p className="mt-6 flex items-baseline gap-2">
                  <span className="text-4xl font-bold tracking-tight">
                    {euros(yearly ? (plan.monthly * 10) / 12 : plan.monthly)}
                  </span>
                  <span className={`text-sm ${main ? "text-indigo-100" : "text-slate-500"}`}>
                    {free ? "no card needed" : "a month"}
                  </span>
                </p>
                {/* Always a line high, so nothing jumps when the price changes. */}
                <p className={`mt-1 min-h-5 text-sm ${main ? "text-indigo-100" : "text-slate-500"}`}>
                  {yearly && !free && `${euros(plan.monthly * 10)} paid once a year`}
                </p>
                <ul className="mb-8 mt-5 flex flex-col gap-2.5 text-[15px]">
                  {plan.includes.map((what) => (
                    <li key={what} className="flex gap-2.5">
                      <Check className={main ? "text-indigo-100" : "text-indigo-600"} />
                      <span className={main ? "" : "text-slate-700"}>{what}</span>
                    </li>
                  ))}
                </ul>
                <button
                  onClick={
                    free
                      ? onStart
                      : () =>
                          dialog.alert({
                            title: `${plan.name} isn't ready yet`,
                            message:
                              "You can't buy it yet, and nothing has been charged. Everything in Free works today.",
                          })
                  }
                  className={`mt-auto rounded-lg px-5 py-3 text-[15px] font-semibold transition ${
                    main
                      ? "bg-white text-indigo-700 hover:bg-indigo-50"
                      : "border border-slate-300 text-slate-900 hover:bg-slate-50"
                  }`}
                >
                  {free ? "Start for free" : `Choose ${plan.name}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Check({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 20 20" className={`mt-0.5 h-5 w-5 shrink-0 ${className}`} aria-hidden="true">
      <path d="M4.5 10.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
