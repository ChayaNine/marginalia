"use client";

// Upgrade (Stripe Checkout) and Manage (Stripe customer portal) buttons.

import { useState, type ReactNode } from "react";
import { messageOf, postJson } from "@/lib/api-client";
import { Button } from "./ui";

export function BillingButton({
  action,
  children,
  variant = "primary",
  size = "md",
  className,
}: {
  action: "checkout" | "portal";
  children: ReactNode;
  variant?: "primary" | "secondary" | "dark";
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className={className}>
      <Button
        variant={variant}
        size={size}
        loading={busy}
        className="w-full"
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const { url } = await postJson<{ url: string }>(`/api/billing/${action}`, {});
            window.location.href = url;
          } catch (e) {
            setError(messageOf(e));
            setBusy(false);
          }
        }}
      >
        {children}
      </Button>
      {error && <p className="mt-2 text-[13px] text-bad">{error}</p>}
    </div>
  );
}
