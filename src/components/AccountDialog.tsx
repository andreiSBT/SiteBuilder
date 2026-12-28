"use client";

import Modal from "./Modal";

/** Who's signed in, and the two ways out. */
export default function AccountDialog({
  email,
  syncError,
  onSignOut,
  onDelete,
  onClose,
}: {
  email: string;
  syncError: string | null;
  onSignOut: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title="Your account" onClose={onClose}>
      <div className="px-5 py-4">
        <p className="text-sm text-slate-900">
          Signed in as <strong className="font-semibold">{email}</strong>
        </p>
        <p className={`mt-2 text-xs leading-relaxed ${syncError ? "text-rose-600" : "text-slate-500"}`}>
          {syncError
            ? `Your sites aren't up to date in your account: ${syncError}`
            : "Sites you've saved are kept in your account, so they're on any computer you sign in on. Signing out takes them off this one."}
        </p>
        <button
          onClick={onSignOut}
          className="mt-4 w-full rounded-md bg-indigo-600 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
        >
          Sign out
        </button>
        <button
          onClick={onDelete}
          className="mt-2 w-full rounded-md py-2 text-xs font-medium text-rose-600 transition hover:bg-rose-50"
        >
          Delete my account…
        </button>
      </div>
    </Modal>
  );
}
