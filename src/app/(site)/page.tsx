// Landing page. Signed-in visitors go straight to their chats.

import {
  ArrowRight,
  BadgeCheck,
  FileSearch,
  GaugeCircle,
  ListChecks,
  Lock,
  MessagesSquare,
} from "lucide-react";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { HowItWorks } from "@/components/HowItWorks";
import { ReceiptsTable } from "@/components/ReceiptsTable";
import { DemoButton } from "@/components/site/DemoButton";
import { LinkButton } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth/current";
import { getPlans } from "@/lib/plans";

export const dynamic = "force-dynamic";

function Feature({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-6 transition hover:border-line-strong hover:shadow-soft">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
        {icon}
      </div>
      <h3 className="mt-4 text-[16px] font-bold tracking-[-0.01em] text-ink">{title}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{children}</p>
    </div>
  );
}

/** A static picture of the chat, in HTML so it stays crisp. */
function ChatPreview() {
  return (
    <div
      className="mx-auto mt-14 max-w-4xl overflow-hidden rounded-3xl border border-line bg-surface shadow-float"
      aria-hidden="true"
    >
      <div className="flex items-center gap-1.5 border-b border-line px-4 py-3">
        <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
        <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
        <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
        <span className="ml-3 text-xs text-ink-faint">margidoc.com/chat</span>
      </div>
      <div className="grid md:grid-cols-[1fr_15rem]">
        <div className="space-y-5 p-5 sm:p-8">
          <div className="flex justify-end">
            <p className="rounded-2xl rounded-br-md bg-muted px-4 py-2.5 text-sm text-ink ring-1 ring-line">
              How often are user access rights reviewed?
            </p>
          </div>
          <div className="flex gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-gradient font-extrabold text-white">
              §
            </span>
            <div className="space-y-2.5 text-left text-sm leading-relaxed text-ink/90">
              <p>
                <strong className="text-ink">Every quarter.</strong> Managers review their team’s
                access, and anything no longer needed is removed
                <span className="cite-marker">1</span>. Privileged accounts are also reviewed after
                any role change<span className="cite-marker">2</span>.
              </p>
              <div className="flex flex-wrap gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line py-1 pr-3 pl-1 text-[12px] text-ink-muted">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand">
                    1
                  </span>
                  Security policy · p. 4
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line py-1 pr-3 pl-1 text-[12px] text-ink-muted">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand">
                    2
                  </span>
                  Security policy · p. 5
                </span>
              </div>
              <p className="inline-flex items-center gap-2 rounded-xl border border-line px-3 py-1.5 text-[13px] text-ink-muted">
                <span className="text-brand">↳</span> Who performs the reviews?
              </p>
            </div>
          </div>
        </div>
        <div className="hidden border-l border-line bg-muted/40 p-5 text-left md:block">
          <p className="text-[11px] font-semibold tracking-wide text-brand uppercase">Source 1</p>
          <p className="mt-1 text-sm font-bold text-ink">Security policy</p>
          <p className="mt-3 rounded-xl bg-surface p-3 text-[13px] leading-relaxed text-ink-muted ring-1 ring-line">
            …{" "}
            <mark className="rounded bg-brand-soft px-0.5 text-ink">
              User access rights are reviewed every quarter
            </mark>{" "}
            by the system owner and the employee’s manager…
          </p>
        </div>
      </div>
    </div>
  );
}

export default async function LandingPage() {
  const user = await getCurrentUser();
  if (user) redirect("/chat");
  const plans = getPlans();

  return (
    <div>
      <section className="mx-auto max-w-4xl pt-12 text-center sm:pt-20">
        <p className="inline-flex items-center gap-2 rounded-full bg-brand-soft px-3 py-1 text-[13px] font-semibold text-brand ring-1 ring-brand/15">
          <BadgeCheck aria-hidden="true" className="h-4 w-4" /> Every answer cites its source
        </p>
        <h1 className="mt-6 text-[2.7rem] leading-[1.03] font-extrabold tracking-[-0.04em] text-ink sm:text-7xl">
          Chat with your documents.
          <br />
          <span className="text-brand-gradient">Get answers with receipts.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-ink-muted sm:text-lg">
          Upload policies, contracts, papers or notes. Ask anything, follow up naturally, and click
          any citation to see the exact passage — or let it draft a whole security questionnaire for
          you to review.
        </p>
        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <LinkButton href="/signup" variant="primary" size="lg">
            Start free <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </LinkButton>
          <DemoButton variant="secondary">Try the demo — no sign-up</DemoButton>
        </div>
        <p className="mt-4 text-[13px] text-ink-faint">
          Free plan: {plans.FREE.dailyAiActions} AI answers a day, {plans.FREE.maxDocuments}{" "}
          documents. No card needed.
        </p>
      </section>

      <ChatPreview />

      <section id="features" className="mt-28">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-extrabold tracking-[-0.03em] text-ink sm:text-[2.6rem]">
            Built for answers you can check
          </h2>
          <p className="mt-3 text-[15px] text-ink-muted">
            Everything a document assistant should do — and the receipts to prove it.
          </p>
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Feature
            icon={<MessagesSquare className="h-5 w-5" />}
            title="Streaming chat that remembers"
          >
            Answers appear as they’re written. Ask “and for admins?” and it knows what you mean.
            Every chat is saved and searchable.
          </Feature>
          <Feature icon={<FileSearch className="h-5 w-5" />} title="Citations you can open">
            Click a [1] to read the passage with the quoted sentence highlighted, or open the
            original PDF at that page.
          </Feature>
          <Feature icon={<BadgeCheck className="h-5 w-5" />} title="Says “I don't know”">
            If your documents don’t cover it, it says so instead of guessing — and flags any
            citation that doesn’t support its sentence.
          </Feature>
          <Feature icon={<ListChecks className="h-5 w-5" />} title="Questionnaire autopilot">
            Import a CSV of questions — security reviews, RFPs, FAQs. Get a cited draft for each,
            approve or edit, export.
          </Feature>
          <Feature icon={<Lock className="h-5 w-5" />} title="Private by default">
            Your documents and chats are yours alone. Export everything as JSON or delete your
            account any time.
          </Feature>
          <Feature icon={<GaugeCircle className="h-5 w-5" />} title="Clear usage, fair plans">
            See today’s answers, tokens and cost by model on your account page. Upgrade only when
            you need more.
          </Feature>
        </div>
      </section>

      <div id="how" className="mt-28">
        <HowItWorks />
      </div>

      <div className="mt-28">
        <ReceiptsTable />
      </div>

      <section className="mt-28 rounded-[2rem] bg-ink px-6 py-14 text-center text-white sm:px-12">
        <h2 className="text-3xl font-extrabold tracking-[-0.03em] sm:text-[2.4rem]">
          Ask your first question in a minute
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-[15px] text-white/70">
          Start with the sample security policy, or bring your own files.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <LinkButton href="/signup" variant="primary" size="lg">
            Create a free account
          </LinkButton>
          <LinkButton href="/pricing" variant="secondary" size="lg">
            See pricing
          </LinkButton>
        </div>
      </section>
    </div>
  );
}
