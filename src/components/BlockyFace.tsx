import { useId } from "react";

/**
 * Blocky: the logo with somebody in it. The bar across the top is a visor, and
 * the block that was still being placed floats over its head, going round while
 * it thinks. The movement is in globals.css, and stops for anyone who has asked
 * their computer for less of it.
 */
export default function BlockyFace({
  size = 28,
  mood = "idle",
}: {
  size?: number;
  mood?: "idle" | "thinking" | "happy";
}) {
  // Two on one page can't share a gradient: hiding the first takes it from both.
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true" className={`sb-blocky sb-blocky--${mood} shrink-0`}>
      <defs>
        <linearGradient id={id} x1="4" y1="10" x2="44" y2="48" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6366f1" />
          <stop offset="1" stopColor="#a855f7" />
        </linearGradient>
      </defs>
      <rect className="sb-blocky__hat" x="19" y="1" width="10" height="8" rx="2.5" fill="#c4a5fb" />
      <rect x="4" y="12" width="40" height="35" rx="11" fill={`url(#${id})`} />
      <rect x="9.5" y="18.5" width="29" height="15" rx="7.5" fill="#fff" />
      {mood === "happy" ? (
        <path d="M15 27.5q2.6-4 5.2 0M27.8 27.5q2.6-4 5.2 0" stroke="#312e81" strokeWidth="2.6" strokeLinecap="round" />
      ) : (
        <g className="sb-blocky__eyes" fill="#312e81">
          <rect x="15.6" y="22" width="4.4" height="8" rx="2.2" />
          <rect x="28" y="22" width="4.4" height="8" rx="2.2" />
        </g>
      )}
      <path d="M20.5 38.8q3.5 2.8 7 0" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
