"use client";

// "12 left today" in the app bar. Starts from the server's count and follows
// updates the chat broadcasts after each answer (a window event), so it never
// lags behind what the composer says.

import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "../ui";

export const USAGE_EVENT = "margidoc:usage";

export function broadcastUsage(usage: { used: number; limit: number }) {
  window.dispatchEvent(new CustomEvent(USAGE_EVENT, { detail: usage }));
}

export function UsagePill({
  used: initialUsed,
  limit: initialLimit,
  href,
}: {
  used: number;
  limit: number;
  href: string;
}) {
  const [{ used, limit }, setUsage] = useState({ used: initialUsed, limit: initialLimit });
  useEffect(
    () => setUsage({ used: initialUsed, limit: initialLimit }),
    [initialUsed, initialLimit],
  );
  useEffect(() => {
    const on = (e: Event) => {
      const detail = (e as CustomEvent<{ used: number; limit: number }>).detail;
      if (detail && Number.isFinite(detail.used)) setUsage(detail);
    };
    window.addEventListener(USAGE_EVENT, on);
    return () => window.removeEventListener(USAGE_EVENT, on);
  }, []);
  const left = Math.max(0, limit - used);
  const low = left <= Math.max(3, Math.round(limit * 0.1));
  return (
    <Link
      href={href}
      data-testid="usage-pill"
      title={`${used} of ${limit} AI answers used today (resets at midnight UTC)`}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold tabular-nums ring-1 ring-inset transition-colors",
        low
          ? "bg-warn-soft text-warn ring-warn/20"
          : "bg-muted text-ink-muted ring-line hover:text-ink",
      )}
    >
      {left}
      <span className="font-medium">left today</span>
    </Link>
  );
}
