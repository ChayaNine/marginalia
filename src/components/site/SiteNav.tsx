// Top navigation for the public pages (landing, pricing, sign-in).

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/current";
import { Logo } from "../Logo";
import { LinkButton } from "../ui";

export async function SiteNav() {
  const user = await getCurrentUser();
  return (
    <header className="sticky top-0 z-50 px-3 pt-3 sm:px-6 sm:pt-4">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 rounded-2xl border border-line/70 bg-white/85 px-4 shadow-soft backdrop-blur-md sm:px-6">
        <div className="flex items-center gap-8">
          <Logo />
          <nav className="hidden items-center gap-1 md:flex" aria-label="Site">
            <Link
              href="/#features"
              className="rounded-full px-3.5 py-1.5 text-sm font-medium text-ink-muted hover:text-ink"
            >
              Features
            </Link>
            <Link
              href="/#how"
              className="rounded-full px-3.5 py-1.5 text-sm font-medium text-ink-muted hover:text-ink"
            >
              How it works
            </Link>
            <Link
              href="/pricing"
              className="rounded-full px-3.5 py-1.5 text-sm font-medium text-ink-muted hover:text-ink"
            >
              Pricing
            </Link>
          </nav>
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          {user ? (
            <LinkButton href="/chat" variant="dark" size="sm">
              Open {user.isGuest ? "demo" : "app"}{" "}
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </LinkButton>
          ) : (
            <>
              <LinkButton href="/login" variant="ghost" size="sm">
                Sign in
              </LinkButton>
              <LinkButton href="/signup" variant="primary" size="sm">
                Start free
              </LinkButton>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
