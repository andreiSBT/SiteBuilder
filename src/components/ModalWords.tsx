"use client";

/** A window with one thing to say, and perhaps one thing to do about it. */
export default function ModalWords({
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
        <button
          onClick={onClick}
          className="mt-5 rounded-md bg-indigo-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-indigo-700"
        >
          {button}
        </button>
      )}
    </div>
  );
}
