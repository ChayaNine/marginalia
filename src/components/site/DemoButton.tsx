"use client";

// "Try the demo": a guest workspace with sample documents, no sign-up.

import { useState, type ReactNode } from "react";
import { messageOf, postJson } from "@/lib/api-client";
import { Button, cn } from "../ui";

export function DemoButton({
  children,
  className,
  variant = "primary",
  size = "lg",
}: {
  children: ReactNode;
  className?: string;
  variant?: "primary" | "secondary" | "dark";
  size?: "md" | "lg";
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className={cn("inline-flex flex-col items-center", className)}>
      <Button
        variant={variant}
        size={size}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await postJson("/api/auth/demo", {});
            window.location.href = "/chat";
          } catch (e) {
            setError(messageOf(e));
            setBusy(false);
          }
        }}
      >
        {children}
      </Button>
      {error && <span className="mt-2 text-[13px] text-bad">{error}</span>}
    </span>
  );
}
