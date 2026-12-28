import { Check } from "lucide-react";
import type { Metadata } from "next";
import { BillingButton } from "@/components/BillingButton";
import { LinkButton, Notice, PageHero, cn } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth/current";
import { getBillingConfig } from "@/lib/billing";
import { getPlans, planFor, type Plan } from "@/lib/plans";

export const metadata: Metadata = { title: "Pricing" };
export const dynamic = "force-dynamic";

function Limits({ plan }: { plan: Plan }) {
  const rows = [
    `${plan.dailyAiActions.toLocaleString()} AI answers a day`,
    `${plan.maxDocuments.toLocaleString()} documents, up to ${plan.maxUploadMb} MB each`,
    `${plan.maxQuestionSets} questionnaires, ${plan.maxQuestionsPerSet} questions each`,
    ...plan.features,
  ];
  return (
    <ul className="mt-6 space-y-2.5 text-sm text-ink">
      {rows.map((r) => (
        <li key={r} className="flex items-start gap-2">
          <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-ok" strokeWidth={2.5} />
          {r}
        </li>
      ))}
    </ul>
  );
}

const faqs = [
  {
    q: "What counts as an AI answer?",
    a: "Each chat reply, one-off question or questionnaire draft that reaches the model. Questions that find nothing in your documents don't count, and uploading doesn't either. The count resets at midnight UTC.",
  },
  {
    q: "Which model answers?",
    a: "The server's configured model (GPT-4o mini by default). Your account page shows the tokens used and the estimated cost by model.",
  },
  {
    q: "Can I cancel any time?",
    a: "Yes. Manage or cancel from your account page; you keep Pro until the end of the period you paid for.",
  },
  {
    q: "Who can see my documents?",
    a: "Only you. Every document, chat and questionnaire belongs to one account, and you can export or delete all of it.",
  },
];

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ billing?: string }>;
}) {
  const { billing } = await searchParams;
  const user = await getCurrentUser();
  const plans = getPlans();
  const current = user ? planFor(user) : null;
  const mode = getBillingConfig().mode;

  const proAction = !user ? (
    <LinkButton href="/signup?next=/pricing" variant="primary" className="w-full">
      Start with Free, upgrade later
    </LinkButton>
  ) : user.isGuest ? (
    <LinkButton href="/signup?next=/pricing" variant="primary" className="w-full">
      Create an account to upgrade
    </LinkButton>
  ) : current?.id === "PRO" ? (
    <BillingButton action="portal" variant="secondary">
      Manage subscription
    </BillingButton>
  ) : mode === "off" ? (
    <p className="rounded-xl bg-muted px-4 py-3 text-center text-sm text-ink-muted">
      Upgrades aren’t switched on for this server yet.
    </p>
  ) : (
    <BillingButton action="checkout">
      Upgrade to Pro{mode === "dev" ? " (test mode)" : ""}
    </BillingButton>
  );

  return (
    <div>
      <PageHero
        title="Simple, fair pricing"
        description="Start free. Upgrade when you need more answers, more documents or bigger files."
      />
      {billing === "cancelled" && (
        <Notice tone="neutral" className="mx-auto mb-8 max-w-xl">
          Checkout was cancelled — nothing was charged.
        </Notice>
      )}
      <div className="mx-auto grid max-w-4xl gap-5 md:grid-cols-2">
        {[plans.FREE, plans.PRO].map((plan) => {
          const pro = plan.id === "PRO";
          return (
            <div
              key={plan.id}
              className={cn(
                "relative flex flex-col rounded-3xl border bg-surface p-7",
                pro ? "border-brand/30 shadow-float ring-1 ring-brand/10" : "border-line",
              )}
            >
              {pro && (
                <span className="absolute -top-3 left-7 rounded-full bg-brand-gradient px-3 py-1 text-[12px] font-semibold text-white shadow-brand">
                  Most popular
                </span>
              )}
              <h2 className="text-lg font-bold text-ink">{plan.label}</h2>
              <p className="mt-1 text-sm text-ink-muted">{plan.blurb}</p>
              <p className="mt-5 flex items-baseline gap-1">
                <span className="text-5xl font-extrabold tracking-[-0.04em] text-ink">
                  ${plan.priceMonthlyUsd}
                </span>
                <span className="text-sm text-ink-muted">/ month</span>
              </p>
              <Limits plan={plan} />
              <div className="mt-auto pt-8">
                {pro ? (
                  proAction
                ) : current?.id === "FREE" ? (
                  <p className="rounded-xl bg-muted px-4 py-3 text-center text-sm font-medium text-ink-muted">
                    Your current plan
                  </p>
                ) : user ? (
                  <LinkButton href="/chat" variant="secondary" className="w-full">
                    Open the app
                  </LinkButton>
                ) : (
                  <LinkButton href="/signup" variant="dark" className="w-full">
                    Create a free account
                  </LinkButton>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-6 text-center text-[13px] text-ink-faint">
        No account? The demo gives you {plans.GUEST.dailyAiActions} answers a day with sample
        documents, kept for 7 days.
        {mode === "dev" &&
          " This server is in billing test mode: upgrading switches plans instantly without payment."}
      </p>

      <section className="mx-auto mt-20 max-w-3xl">
        <h2 className="text-center text-2xl font-extrabold tracking-[-0.03em] text-ink">
          Questions
        </h2>
        <dl className="mt-8 divide-y divide-line rounded-2xl border border-line bg-surface">
          {faqs.map((f) => (
            <div key={f.q} className="px-6 py-5">
              <dt className="font-semibold text-ink">{f.q}</dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-ink-muted">{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
