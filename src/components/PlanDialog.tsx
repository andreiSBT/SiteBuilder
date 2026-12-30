"use client";

import { useState } from "react";
import { euros, planCalled, type PaidPlan } from "@/lib/plans";
import { writePrefs } from "@/lib/prefs";
import Modal from "./Modal";
import { BillingSwitch, Check, Soon } from "./Pricing";
import { usePrefs } from "./usePrefs";

/** Where a plan is paid for, once they cost anything. Until then it's one button. */
export default function PlanDialog({
  start,
  startYearly = false,
  onClose,
}: {
  start: PaidPlan;
  startYearly?: boolean;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<PaidPlan>(start);
  const [yearly, setYearly] = useState(startYearly);
  const [got, setGot] = useState(false);
  const { plan: current } = usePrefs();
  const plan = planCalled(picked);
  const price = euros(yearly ? plan.monthly * 10 : plan.monthly);

  if (got) {
    const later = plan.includes.some(({ soon }) => soon);
    return (
      <Modal title={`You have ${plan.name}`} onClose={onClose}>
        <div className="flex flex-col items-center px-5 py-8 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-indigo-50">
            <Check className="text-indigo-600" />
          </span>
          <p className="mt-4 text-base font-semibold text-slate-900">It&apos;s yours, and it cost nothing.</p>
          <p className="mt-1.5 max-w-xs text-[13px] leading-relaxed text-slate-500">
            Your logo goes at the top of the Theme tab. Visitors and Older versions are behind the dots at the top, and a password is under Publish.
            {picked === "studio" && " Work together and Hand it over are behind the dots too."}
            {later && " The parts still being made will turn up here when they're ready."}
          </p>
          <button
            onClick={onClose}
            className="mt-6 w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            Done
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Get a plan" onClose={onClose}>
      <div className="px-5 py-4">
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Plan">
          {(["plus", "studio"] as const).map((id) => {
            const { name, monthly } = planCalled(id);
            return (
              <button
                key={id}
                onClick={() => setPicked(id)}
                aria-pressed={picked === id}
                className={`rounded-lg border px-3.5 py-2.5 text-left transition ${
                  picked === id ? "border-indigo-600 bg-indigo-50" : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <span className="block text-sm font-semibold text-slate-900">{name}</span>
                <span className="block text-xs text-slate-500">
                  {current === id ? "The one you have" : `${euros(yearly ? (monthly * 10) / 12 : monthly)} a month`}
                </span>
              </button>
            );
          })}
        </div>

        <ul className="mt-4 flex flex-col gap-2 text-[13px]">
          {plan.includes.map(({ what, soon }) => (
            <li key={what} className="flex items-start gap-2">
              <Check className={soon ? "text-slate-300" : "text-indigo-600"} />
              <span className={`flex-1 pt-0.5 ${soon ? "text-slate-500" : "text-slate-700"}`}>{what}</span>
              {soon && <Soon />}
            </li>
          ))}
        </ul>

        <div className="mt-5 border-t border-slate-100 pt-4">
          <BillingSwitch yearly={yearly} onChange={setYearly} />
          <dl className="mt-4 grid grid-cols-[1fr_auto] gap-y-1.5 text-[13px] text-slate-600">
            <dt>
              {plan.name}, one {yearly ? "year" : "month"}
            </dt>
            <dd className="text-right">{price}</dd>
            <dt>Free for now</dt>
            <dd className="text-right">−{price}</dd>
            <dt className="mt-1.5 text-base font-semibold text-slate-900">To pay today</dt>
            <dd className="mt-1.5 text-right text-base font-semibold text-slate-900">€0</dd>
          </dl>
        </div>

        <button
          disabled={current === picked}
          onClick={() => {
            writePrefs({ plan: picked });
            setGot(true);
          }}
          className="mt-4 w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-40"
        >
          {current === picked ? `You have ${plan.name}` : "Get it"}
        </button>
        <p className="mt-2.5 text-center text-[11px] leading-relaxed text-slate-500">
          No card needed, and it won&apos;t start charging you by itself.
        </p>
        {current !== "free" && (
          <button
            onClick={() => {
              writePrefs({ plan: "free" });
              onClose();
            }}
            className="mt-1 w-full rounded-md py-2 text-xs font-medium text-slate-500 transition hover:bg-slate-50 hover:text-slate-700"
          >
            Go back to Free
          </button>
        )}
      </div>
    </Modal>
  );
}
