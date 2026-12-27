"use client";

import { FileText, ListChecks, MessageSquare } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "../ui";

const links = [
  { href: "/chat", label: "Chat", icon: MessageSquare },
  { href: "/documents", label: "Library", icon: FileText },
  { href: "/question-sets", label: "Questionnaires", icon: ListChecks },
];

export function AppNavLinks({ className }: { className?: string }) {
  const pathname = usePathname();
  return (
    <nav className={cn("flex items-center gap-1", className)} aria-label="Primary">
      {links.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
              active ? "bg-muted text-ink" : "text-ink-muted hover:text-ink",
            )}
          >
            <Icon aria-hidden="true" className="h-4 w-4" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
