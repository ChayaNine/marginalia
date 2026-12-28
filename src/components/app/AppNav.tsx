// The signed-in top bar: sections, today's AI usage, model, account.

import Link from "next/link";
import { getProvider, providerLabel } from "@/lib/ai";
import type { SessionUser } from "@/lib/auth/session";
import { planFor } from "@/lib/plans";
import { aiActionsToday } from "@/lib/usage";
import { Logo } from "../Logo";
import { cn } from "../ui";
import { AccountMenu } from "./AccountMenu";
import { AppNavLinks } from "./AppNavLinks";
import { UsagePill } from "./UsagePill";

export async function AppNav({ user }: { user: SessionUser }) {
  const provider = getProvider();
  const demo = provider.name === "mock";
  const plan = planFor(user);
  const used = await aiActionsToday(user.id);

  return (
    <header className="z-40 shrink-0 border-b border-line bg-white">
      <div className="flex h-14 items-center justify-between gap-3 px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-5">
          <Logo href="/chat" />
          <AppNavLinks className="hidden md:flex" />
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <span
            className="hidden items-center gap-2 text-[13px] font-medium text-ink-muted lg:inline-flex"
            title={`Embeddings: ${provider.embeddingModel} · Chat: ${provider.chatModel}`}
          >
            <span
              aria-hidden="true"
              className={cn("h-2 w-2 rounded-full", demo ? "bg-amber-500" : "bg-emerald-500")}
            />
            {providerLabel()}
          </span>
          <UsagePill
            used={used}
            limit={plan.dailyAiActions}
            href={user.isGuest ? "/signup" : "/account"}
          />
          {plan.id !== "PRO" && (
            <Link
              href="/pricing"
              className="hidden rounded-full bg-brand-gradient px-3 py-1 text-[13px] font-semibold text-white shadow-brand hover:brightness-110 sm:inline-flex"
            >
              Upgrade
            </Link>
          )}
          <AccountMenu name={user.name} email={user.email} isGuest={user.isGuest} plan={plan.id} />
        </div>
      </div>
      <div className="border-t border-line px-2 py-1.5 md:hidden">
        <AppNavLinks className="overflow-x-auto" />
      </div>
    </header>
  );
}
