"use client";

import { useRef, useState } from "react";
import { normalizeUrl } from "@/lib/blocks";
import { readClipboard } from "@/lib/pastedPicture";
import { uploadImage } from "@/lib/uploadImage";

/** A picture: choose one, drop one, or paste an address. */
export default function ImageField({
  value,
  onChange,
}: {
  value: string;
  onChange: (url: string) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async (file: Blob | null | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await uploadImage(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't add that picture.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="flex flex-col gap-1.5"
      onPaste={(e) => {
        // The picture itself. An address goes in the box, as it always has.
        const { file } = readClipboard(e.clipboardData);
        if (!file) return;
        e.preventDefault();
        e.stopPropagation();
        add(file);
      }}
    >
      <button
        type="button"
        disabled={busy}
        onClick={() => picker.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          add(e.dataTransfer.files[0]);
        }}
        className={`flex min-h-20 w-full flex-col items-center justify-center gap-1.5 overflow-hidden rounded-md border border-dashed p-2 text-xs font-medium transition ${
          over
            ? "border-indigo-500 bg-indigo-50 text-indigo-700"
            : "border-slate-300 text-slate-600 hover:border-indigo-400 hover:text-indigo-600"
        }`}
      >
        {value && !busy && (
          // Any address at all can be in here, which next/image can't take.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={normalizeUrl(value)} alt="" className="max-h-28 max-w-full rounded object-contain" />
        )}
        {busy ? "Adding…" : value ? "Change picture" : "Choose a picture, or drop one here"}
      </button>
      {value && !busy && (
        <button
          type="button"
          onClick={() => onChange("")}
          className="self-start text-[11px] font-medium text-slate-500 transition hover:text-rose-600"
        >
          Remove picture
        </button>
      )}
      <input
        ref={picker}
        autoComplete="off"
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          add(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        autoComplete="off"
        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
        value={value}
        placeholder="or paste a picture or its address"
        aria-label="Picture address"
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
      />
      {error && <p className="text-[11px] leading-relaxed text-rose-600">{error}</p>}
    </div>
  );
}
