import { useEffect, useState } from "react";

/** Is Claude switched on here? No until we hear otherwise. */
export function useClaude(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/ai/page")
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setAvailable(!!data?.available);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return available;
}
