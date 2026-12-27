// Account: who you are, what you've used, your plan, security and your data.

import type { Metadata } from "next";
import type { ReactNode } from "react";
import {
  DataControls,
  PasswordForm,
  ProfileForm,
  SessionsCard,
} from "@/components/app/AccountForms";
import { BillingButton } from "@/components/BillingButton";
import { AppPage, Card, LinkButton, Notice, cn } from "@/components/ui";
import { getProvider } from "@/lib/ai";
import { requirePageUser } from "@/lib/auth/current";
import { getBillingConfig } from "@/lib/billing";
import { formatBytes, formatNumber, formatRelative } from "@/lib/format";
import { usageSummary } from "@/lib/usage";

export const metadata: Metadata = { title: "Account" };
export const dynamic = "force-dynamic";

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card className="p-6">
      <h2 className="text-[15px] font-bold text-ink">{title}</h2>
      {description && <p className="mt-0.5 text-[13px] text-ink-muted">{description}</p>}
      <div className="mt-4">{children}</div>
    </Card>
  );
}

function Meter({
  label,
  used,
  limit,
  detail,
}: {
  label: string;
  used: number;
  limit: number;
  detail?: string;
}) {
  const share = limit > 0 ? Math.min(1, used / limit) : 0;
  const tone = share >= 1 ? "bg-bad" : share >= 0.8 ? "bg-warn" : "bg-brand-gradient";
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold text-ink">{label}</span>
        <span className="tabular-nums text-ink-muted">
          <span className="font-semibold text-ink">{formatNumber(used)}</span> /{" "}
          {formatNumber(limit)}
        </span>
      </div>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-muted ring-1 ring-inset ring-line"
        role="progressbar"
        aria-valuenow={used}
        aria-valuemax={limit}
        aria-label={label}
      >
        <div
          className={cn("h-full rounded-full", tone)}
          style={{ width: `${Math.max(share * 100, used > 0 ? 2 : 0)}%` }}
        />
      </div>
      {detail && <p className="mt-1 text-[12px] text-ink-faint">{detail}</p>}
    </div>
  );
}

const KIND_LABEL: Record<string, string> = {
  chat: "Chat answer",
  ask: "Quick answer",
  draft: "Questionnaire draft",
  upload: "Document indexed",
  assist: "Assist",
};

function usd(n: number): string {
  if (n === 0) return "$0.00";
  return n < 0.01 ? `<$0.01` : `$${n.toFixed(2)}`;
}

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ billing?: string; dev?: string }>;
}) {
  const { billing, dev } = await searchParams;
  const user = await requirePageUser("/account");
  const usage = await usageSummary(user);
  const plan = usage.plan;
  const billingMode = getBillingConfig().mode;
  const provider = getProvider();
  const resetIn = Math.max(
    0,
    Math.round((new Date(usage.resetAt).getTime() - Date.now()) / 3_600_000),
  );

  return (
    <AppPage>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-ink-muted">Account</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-[-0.03em] text-ink">
            {user.isGuest ? "Demo workspace" : user.name}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            {user.isGuest ? "Guest" : user.email} · member since{" "}
            {formatRelative(user.createdAt.toISOString())}
          </p>
        </div>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-sm font-semibold",
            plan.id === "PRO"
              ? "bg-brand-gradient text-white shadow-brand"
              : "bg-muted text-ink-muted ring-1 ring-line",
          )}
        >
          {plan.label} plan
        </span>
      </div>

      {billing === "success" && (
        <Notice tone={plan.id === "PRO" ? "ok" : "info"} className="mb-6">
          {plan.id === "PRO"
            ? `You’re on Pro${dev ? " (test mode — no payment taken)" : ""}. Thank you!`
            : "Payment received. Your plan switches to Pro as soon as Stripe confirms it — refresh in a few seconds."}
        </Notice>
      )}
      {billing === "cancelled" && dev && (
        <Notice tone="neutral" className="mb-6">
          Subscription cancelled (test mode). You’re back on Free.
        </Notice>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Section
            title="Today"
            description={`Resets at midnight UTC (in about ${resetIn} hour${resetIn === 1 ? "" : "s"}).`}
          >
            <div className="space-y-5">
              <Meter
                label="AI answers"
                used={usage.aiActionsToday}
                limit={plan.dailyAiActions}
                detail="Chat replies, quick answers and questionnaire drafts. Questions that find nothing don't count."
              />
              <Meter
                label="Documents"
                used={usage.documents}
                limit={plan.maxDocuments}
                detail={`${formatBytes(usage.storageBytes)} stored · files up to ${plan.maxUploadMb} MB`}
              />
              <Meter
                label="Questionnaires"
                used={usage.questionSets}
                limit={plan.maxQuestionSets}
                detail={`Up to ${plan.maxQuestionsPerSet} questions each`}
              />
            </div>
          </Section>

          <Section
            title="This month"
            description="Tokens sent to and received from the model, and what they cost at list prices."
          >
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line ring-1 ring-line sm:grid-cols-4">
              {[
                ["AI answers", formatNumber(usage.month.aiActions)],
                ["Input tokens", formatNumber(usage.month.inputTokens)],
                ["Output tokens", formatNumber(usage.month.outputTokens)],
                ["Estimated cost", usd(usage.month.costUsd)],
              ].map(([k, v]) => (
                <div key={k} className="bg-surface px-4 py-3">
                  <dt className="text-[12px] text-ink-faint">{k}</dt>
                  <dd className="mt-0.5 text-lg font-bold tabular-nums text-ink">{v}</dd>
                </div>
              ))}
            </dl>
            {usage.byModel.length > 0 ? (
              <table className="mt-4 w-full text-left text-sm">
                <thead className="text-[12px] text-ink-faint">
                  <tr>
                    <th className="py-1.5 font-medium">Model</th>
                    <th className="py-1.5 text-right font-medium">Input</th>
                    <th className="py-1.5 text-right font-medium">Output</th>
                    <th className="py-1.5 text-right font-medium">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {usage.byModel.map((m) => (
                    <tr key={m.model}>
                      <td className="py-2 font-mono text-[13px] text-ink">{m.model}</td>
                      <td className="py-2 text-right tabular-nums">
                        {formatNumber(m.inputTokens)}
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {formatNumber(m.outputTokens)}
                      </td>
                      <td className="py-2 text-right tabular-nums">{usd(m.costUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="mt-4 text-[13px] text-ink-faint">
                {provider.name === "mock"
                  ? "This server is in demo mode (no paid model), so there's no token cost."
                  : "No model usage yet this month."}
              </p>
            )}
          </Section>

          <Section title="Recent activity">
            {usage.recent.length === 0 ? (
              <p className="text-[13px] text-ink-faint">
                Nothing yet. Ask a question in Chat to get started.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {usage.recent.map((r, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="text-ink">{KIND_LABEL[r.kind] ?? r.kind}</span>
                    <span className="flex items-center gap-3 text-[12px] text-ink-faint">
                      {r.inputTokens + r.outputTokens > 0 && (
                        <span className="tabular-nums">
                          {formatNumber(r.inputTokens + r.outputTokens)} tokens
                        </span>
                      )}
                      <span>{formatRelative(r.createdAt)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <div className="space-y-5">
          <Section title="Plan & billing">
            <p className="text-sm text-ink">
              <span className="font-semibold">{plan.label}</span>
              {plan.priceMonthlyUsd > 0 && (
                <span className="text-ink-muted"> · ${plan.priceMonthlyUsd}/month</span>
              )}
            </p>
            {user.subscriptionStatus && (
              <p className="mt-1 text-[13px] text-ink-muted">
                Subscription: {user.subscriptionStatus.replace("_", " ")}
                {user.currentPeriodEnd &&
                  ` · renews ${user.currentPeriodEnd.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`}
              </p>
            )}
            {user.subscriptionStatus === "past_due" && (
              <Notice tone="warn" className="mt-3">
                Your last payment didn’t go through. Update your card to keep Pro.
              </Notice>
            )}
            <div className="mt-4">
              {user.isGuest ? (
                <LinkButton href="/signup" variant="primary" className="w-full">
                  Create a free account
                </LinkButton>
              ) : plan.id === "PRO" ? (
                <BillingButton action="portal" variant="secondary">
                  {billingMode === "dev" ? "Cancel Pro (test mode)" : "Manage subscription"}
                </BillingButton>
              ) : billingMode === "off" ? (
                <p className="text-[13px] text-ink-muted">
                  Upgrades aren’t switched on for this server yet.
                </p>
              ) : (
                <BillingButton action="checkout">Upgrade to Pro</BillingButton>
              )}
            </div>
            <LinkButton href="/pricing" variant="ghost" size="sm" className="mt-2 w-full">
              Compare plans
            </LinkButton>
          </Section>

          {!user.isGuest && (
            <Section title="Profile">
              <ProfileForm name={user.name} />
            </Section>
          )}
          {!user.isGuest && (
            <Section title="Password">
              <PasswordForm />
            </Section>
          )}
          <Section title="Signed-in devices">
            <SessionsCard />
          </Section>
          <Section title="Your data">
            <DataControls isGuest={user.isGuest} />
          </Section>
        </div>
      </div>
    </AppPage>
  );
}
