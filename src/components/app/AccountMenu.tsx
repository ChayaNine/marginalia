"use client";

// The avatar button and its menu: account, plan, sign out.

import { CreditCard, LogOut, Sparkles, UserRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import { cn } from "../ui";

export function AccountMenu({
  name,
  email,
  isGuest,
  plan,
}: {
  name: string;
  email: string | null;
  isGuest: boolean;
  plan: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  async function signOut() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    window.location.href = "/";
  }

  const initial = (isGuest ? "G" : name.trim().charAt(0) || "?").toUpperCase();
  const item =
    "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-muted";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-gradient text-sm font-bold text-white shadow-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-2"
      >
        {initial}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-64 rounded-2xl border border-line bg-surface p-1.5 shadow-float"
        >
          <div className="px-3 pt-2 pb-2.5">
            <p className="truncate text-sm font-semibold text-ink">
              {isGuest ? "Guest (demo)" : name}
            </p>
            <p className="truncate text-xs text-ink-muted">
              {isGuest ? "Work here is kept for 7 days" : email}
            </p>
            <span
              className={cn(
                "mt-2 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold",
                plan === "PRO"
                  ? "bg-brand-gradient text-white"
                  : "bg-muted text-ink-muted ring-1 ring-line",
              )}
            >
              {plan === "PRO" ? "Pro" : plan === "GUEST" ? "Demo" : "Free"}
            </span>
          </div>
          <div className="my-1 h-px bg-line" />
          {isGuest ? (
            <Link role="menuitem" href="/signup" className={item} onClick={() => setOpen(false)}>
              <Sparkles aria-hidden="true" className="h-4 w-4 text-brand" /> Save work — create
              account
            </Link>
          ) : (
            <Link role="menuitem" href="/account" className={item} onClick={() => setOpen(false)}>
              <UserRound aria-hidden="true" className="h-4 w-4 text-ink-muted" /> Account & usage
            </Link>
          )}
          <Link role="menuitem" href="/pricing" className={item} onClick={() => setOpen(false)}>
            <CreditCard aria-hidden="true" className="h-4 w-4 text-ink-muted" />{" "}
            {plan === "PRO" ? "Plans" : "Upgrade to Pro"}
          </Link>
          <div className="my-1 h-px bg-line" />
          <button role="menuitem" type="button" className={item} onClick={signOut}>
            <LogOut aria-hidden="true" className="h-4 w-4 text-ink-muted" />{" "}
            {isGuest ? "Leave demo" : "Sign out"}
          </button>
        </div>
      )}
    </div>
  );
}
