// The wordmark: a gradient section sign (the same "§" used for passage numbers in
// citations) followed by the name.

import Link from "next/link";
import { APP_NAME } from "@/lib/brand";
import { cn } from "./ui";

export function Logo({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "flex items-center gap-1.5 text-[17px] font-bold tracking-[-0.02em] text-ink",
        className,
      )}
      aria-label={`${APP_NAME} home`}
    >
      <span
        aria-hidden="true"
        className="text-brand-gradient text-[22px] leading-none font-extrabold"
      >
        §
      </span>
      {APP_NAME.toLowerCase()}
    </Link>
  );
}
