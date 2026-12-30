"use client";

import { daysLeft, type Deleted } from "@/lib/kept";
import { timeAgo } from "@/lib/projects";
import Modal from "./Modal";
import ModalWords from "./ModalWords";

/** Sites that were deleted, until their thirty days are up. */
export default function DeletedDialog({
  deleted,
  hasPlan,
  onGetPlan,
  onBringBack,
  onForget,
  onClose,
}: {
  deleted: Deleted[];
  hasPlan: boolean;
  onGetPlan: () => void;
  onBringBack: (one: Deleted) => void;
  onForget: (one: Deleted) => void;
  onClose: () => void;
}) {
  return (
    <Modal title="Deleted sites" onClose={onClose}>
      {deleted.length === 0 ? (
        <ModalWords title="Nothing here" text="A site you delete stays here for 30 days, in case you want it back." />
      ) : (
        <>
          <ul className="divide-y divide-slate-100 px-5">
            {deleted.map((one) => {
              const left = daysLeft(one.at);
              return (
                <li key={one.id} className="py-3.5">
                  <p className="truncate text-sm font-semibold text-slate-900">{one.name}</p>
                  <p className="text-xs text-slate-500">
                    Deleted {timeAgo(one.at)}, kept for {left} more {left === 1 ? "day" : "days"}
                  </p>
                  <div className="mt-2 flex gap-5 text-[13px] font-medium">
                    {hasPlan && (
                      <button onClick={() => onBringBack(one)} className="text-indigo-700 hover:underline">
                        Get it back
                      </button>
                    )}
                    {/* Theirs to be rid of, whatever they pay. */}
                    <button onClick={() => onForget(one)} className="text-rose-600 hover:underline">
                      Delete for good
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          {!hasPlan && (
            <div className="flex items-center justify-between gap-4 border-t border-slate-100 px-5 py-4">
              <p className="text-[13px] leading-relaxed text-slate-600">
                Getting one back is part of Plus, which is free for now.
              </p>
              <button
                onClick={onGetPlan}
                className="shrink-0 rounded-md bg-indigo-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-indigo-700"
              >
                Get Plus
              </button>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
