"use client";

import { useState } from "react";
import { PLANS, euros, type PaidPlan } from "@/lib/plans";
import { usePrefs } from "./usePrefs";

export default function Pricing({
  onStart,
  onGet,
}: {
  onStart: () => void;
  onGet: (plan: PaidPlan, yearly: boolean) => void;
}) {
  const [yearly, setYearly] = useState(false);
  const { plan: current } = usePrefs();

  return (
    <section id="pricing" className="scroll-mt-14 border-t border-slate-200">
      <div className="mx-auto max-w-6xl px-5 py-16">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Pricing</h2>
            <p className="mt-1 text-[15px] text-slate-500">
              Every plan is free for now, while the paid ones are being finished.
            </p>
          </div>
          <BillingSwitch yearly={yearly} onChange={setYearly} />
        </div>

        <div className="mt-8 grid gap-5 lg:grid-cols-3">
          {PLANS.map((plan) => {
            const { id } = plan;
            const main = id === "plus";
            const mine = id === current;
            return (
              <div
                key={id}
                className={`flex flex-col rounded-xl p-6 ${
                  main ? "sb-own-palette border border-indigo-600 bg-indigo-600 text-white" : "border border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-lg font-semibold">{plan.name}</h3>
                  {(mine || id !== "free") && (
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                        main ? "bg-indigo-700 text-white" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {mine ? "Your plan" : "Free for now"}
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
                    {id === "free" ? "no card needed" : "a month"}
                  </span>
                </p>
                {/* Always a line high, so nothing jumps when the price changes. */}
                <p className={`mt-1 min-h-5 text-sm ${main ? "text-indigo-100" : "text-slate-500"}`}>
                  {yearly && id !== "free" && `${euros(plan.monthly * 10)} paid once a year`}
                </p>
                <ul className="mb-8 mt-5 flex flex-col gap-2.5 text-[15px]">
                  {plan.includes.map(({ what, soon }) => (
                    <li key={what} className="flex gap-2.5">
                      <Check className={main ? "text-indigo-100" : "text-indigo-600"} />
                      <span className={`flex-1 ${main ? "" : "text-slate-700"}`}>{what}</span>
                      {soon && <Soon main={main} />}
                    </li>
                  ))}
                </ul>
                <button
                  onClick={id === "free" ? onStart : () => onGet(id, yearly)}
                  className={`mt-auto rounded-lg px-5 py-3 text-[15px] font-semibold transition ${
                    main
                      ? "bg-white text-indigo-700 hover:bg-indigo-50"
                      : "border border-slate-300 text-slate-900 hover:bg-slate-50"
                  }`}
                >
                  {id === "free" ? "Start for free" : mine ? "See your plan" : `Get ${plan.name}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/** Listed, but not built yet. */
export function Soon({ main }: { main?: boolean }) {
  return (
    <span
      className={`mt-0.5 shrink-0 self-start rounded-full px-2 py-0.5 text-[11px] font-medium ${
        main ? "bg-indigo-700 text-white" : "bg-slate-100 text-slate-600"
      }`}
    >
      Soon
    </span>
  );
}

export function BillingSwitch({ yearly, onChange }: { yearly: boolean; onChange: (yearly: boolean) => void }) {
  return (
    <div className="flex gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label="How to pay">
      {[false, true].map((year) => (
        <button
          key={String(year)}
          onClick={() => onChange(year)}
          aria-pressed={yearly === year}
          className={`flex-1 whitespace-nowrap rounded-md px-3.5 py-1.5 text-sm font-medium transition ${
            yearly === year ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          {year ? "Yearly, 2 months free" : "Monthly"}
        </button>
      ))}
    </div>
  );
}

export function Check({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 20 20" className={`mt-0.5 h-5 w-5 shrink-0 ${className}`} aria-hidden="true">
      <path d="M4.5 10.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
