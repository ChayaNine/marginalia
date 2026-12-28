// Billing with Stripe Checkout (subscriptions) and the Stripe customer portal.
//
//   Upgrade:  POST /api/billing/checkout → Stripe-hosted checkout → back to /account
//   Manage:   POST /api/billing/portal   → Stripe-hosted portal (card, cancel, invoices)
//   Truth:    POST /api/billing/webhook  → signed events update User.plan
//
// The plan only ever changes from a verified webhook (or dev mode), never from
// the browser coming back to a success URL — that URL can be typed by anyone.
//
// Modes:
//   "stripe" – STRIPE_SECRET_KEY and STRIPE_PRICE_PRO are set (test or live keys)
//   "dev"    – not production and no Stripe keys: "Upgrade" switches plans
//              instantly so the whole flow can be tried locally
//   "off"    – production without keys: upgrade buttons explain billing isn't set up

import Stripe from "stripe";
import { prisma } from "@/lib/db";
import { BillingNotConfiguredError, ConflictError, ValidationError } from "@/lib/errors";
import type { SessionUser } from "@/lib/auth/session";

export type BillingMode = "stripe" | "dev" | "off";

export type BillingConfig = {
  mode: BillingMode;
  secretKey?: string;
  webhookSecret?: string;
  pricePro?: string;
  appUrl?: string;
};

export function getBillingConfig(): BillingConfig {
  const secretKey = process.env.STRIPE_SECRET_KEY || undefined;
  const pricePro = process.env.STRIPE_PRICE_PRO || undefined;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || undefined;
  const appUrl = process.env.APP_URL?.replace(/\/+$/, "") || undefined;
  if (secretKey && pricePro) return { mode: "stripe", secretKey, pricePro, webhookSecret, appUrl };
  const devAllowed = process.env.BILLING_DEV_MODE
    ? process.env.BILLING_DEV_MODE === "true"
    : process.env.NODE_ENV !== "production";
  return { mode: devAllowed ? "dev" : "off", appUrl };
}

let client: Stripe | undefined;
let clientKey: string | undefined;

export function stripeClient(secretKey: string): Stripe {
  if (!client || clientKey !== secretKey) {
    client = new Stripe(secretKey, { maxNetworkRetries: 2, appInfo: { name: "Margidoc" } });
    clientKey = secretKey;
  }
  return client;
}

/** Public base URL: APP_URL, else what the proxy says the request came in on. */
export function appBaseUrl(request: Request, config = getBillingConfig()): string {
  if (config.appUrl) return config.appUrl;
  const url = new URL(request.url);
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    url.protocol.replace(":", "");
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host") ||
    url.host;
  return `${proto}://${host}`;
}

export type CheckoutResult = { url: string; mode: BillingMode };

export async function startCheckout(user: SessionUser, request: Request): Promise<CheckoutResult> {
  if (user.isGuest) throw new ValidationError("Create a free account before upgrading.");
  if (user.plan === "PRO" && user.subscriptionStatus !== "canceled") {
    throw new ConflictError(
      "You're already on Pro. Manage your subscription from your account page.",
    );
  }
  const config = getBillingConfig();
  const base = appBaseUrl(request, config);

  if (config.mode === "dev") {
    await setPlan(user.id, {
      plan: "PRO",
      subscriptionStatus: "active",
      currentPeriodEnd: inDays(30),
    });
    return { url: `${base}/account?billing=success&dev=1`, mode: "dev" };
  }
  if (config.mode !== "stripe" || !config.secretKey || !config.pricePro)
    throw new BillingNotConfiguredError();

  const stripe = stripeClient(config.secretKey);
  let customerId = user.stripeCustomerId;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: user.email ?? undefined,
      name: user.name,
      metadata: { userId: user.id },
    });
    customerId = customer.id;
    await prisma.user.update({ where: { id: user.id }, data: { stripeCustomerId: customerId } });
  }
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    client_reference_id: user.id,
    line_items: [{ price: config.pricePro, quantity: 1 }],
    allow_promotion_codes: true,
    subscription_data: { metadata: { userId: user.id } },
    success_url: `${base}/account?billing=success`,
    cancel_url: `${base}/pricing?billing=cancelled`,
  });
  if (!session.url) throw new ConflictError("Stripe did not return a checkout URL.");
  return { url: session.url, mode: "stripe" };
}

export async function openPortal(user: SessionUser, request: Request): Promise<CheckoutResult> {
  const config = getBillingConfig();
  const base = appBaseUrl(request, config);
  if (config.mode === "dev") {
    // Dev mode has no portal: "manage" cancels, so the downgrade path can be tried too.
    await setPlan(user.id, {
      plan: "FREE",
      subscriptionStatus: "canceled",
      currentPeriodEnd: null,
    });
    return { url: `${base}/account?billing=cancelled&dev=1`, mode: "dev" };
  }
  if (config.mode !== "stripe" || !config.secretKey) throw new BillingNotConfiguredError();
  if (!user.stripeCustomerId) throw new ValidationError("There is no subscription to manage yet.");
  const session = await stripeClient(config.secretKey).billingPortal.sessions.create({
    customer: user.stripeCustomerId,
    return_url: `${base}/account`,
  });
  return { url: session.url, mode: "stripe" };
}

function inDays(days: number): Date {
  return new Date(Date.now() + days * 86_400_000);
}

async function setPlan(
  userId: string,
  data: {
    plan: "FREE" | "PRO";
    subscriptionStatus: string | null;
    currentPeriodEnd: Date | null;
    stripeSubscriptionId?: string | null;
    stripeCustomerId?: string;
  },
) {
  await prisma.user.update({ where: { id: userId }, data });
}

/** Subscription states that keep Pro features (past_due: Stripe is still retrying the card). */
const PRO_STATUSES = new Set(["active", "trialing", "past_due"]);

function periodEnd(subscription: Stripe.Subscription): Date | null {
  // Newer API versions moved current_period_end onto the subscription items.
  const legacy = (subscription as unknown as { current_period_end?: number }).current_period_end;
  const fromItem = subscription.items?.data?.[0]?.current_period_end;
  const seconds = fromItem ?? legacy;
  return typeof seconds === "number" ? new Date(seconds * 1000) : null;
}

async function userForCustomer(customerId: string | null, metadataUserId?: string | null) {
  if (customerId) {
    const byCustomer = await prisma.user.findUnique({
      where: { stripeCustomerId: customerId },
      select: { id: true },
    });
    if (byCustomer) return byCustomer.id;
  }
  if (metadataUserId) {
    const byId = await prisma.user.findUnique({
      where: { id: metadataUserId },
      select: { id: true },
    });
    if (byId) return byId.id;
  }
  return null;
}

const idOf = (value: string | { id: string } | null | undefined) =>
  typeof value === "string" ? value : (value?.id ?? null);

export type WebhookOutcome = {
  received: true;
  duplicate?: boolean;
  handled: boolean;
  type: string;
};

/**
 * Verifies and applies one Stripe event. Throws ValidationError on a bad
 * signature (→ 400, Stripe retries). Each event id is applied once.
 */
export async function handleStripeWebhook(
  rawBody: string,
  signature: string | null,
): Promise<WebhookOutcome> {
  const config = getBillingConfig();
  const secret = config.webhookSecret ?? process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new BillingNotConfiguredError();
  if (!signature) throw new ValidationError("Missing Stripe-Signature header");

  let event: Stripe.Event;
  try {
    event = stripeClient(config.secretKey ?? "sk_test_unused").webhooks.constructEvent(
      rawBody,
      signature,
      secret,
    );
  } catch {
    throw new ValidationError("Invalid Stripe signature");
  }

  const seen = await prisma.processedStripeEvent.findUnique({
    where: { id: event.id },
    select: { id: true },
  });
  if (seen) return { received: true, duplicate: true, handled: false, type: event.type };

  let handled = true;
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object;
      if (session.mode !== "subscription") {
        handled = false;
        break;
      }
      const customerId = idOf(session.customer);
      const userId = await userForCustomer(customerId, session.client_reference_id);
      if (!userId) {
        handled = false;
        break;
      }
      await setPlan(userId, {
        plan: "PRO",
        subscriptionStatus: "active",
        currentPeriodEnd: null,
        stripeSubscriptionId: idOf(session.subscription),
        ...(customerId ? { stripeCustomerId: customerId } : {}),
      });
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const subscription = event.data.object;
      const userId = await userForCustomer(
        idOf(subscription.customer),
        subscription.metadata?.userId,
      );
      if (!userId) {
        handled = false;
        break;
      }
      const deleted = event.type === "customer.subscription.deleted";
      const status = deleted ? "canceled" : subscription.status;
      await setPlan(userId, {
        plan: !deleted && PRO_STATUSES.has(status) ? "PRO" : "FREE",
        subscriptionStatus: status,
        currentPeriodEnd: deleted ? null : periodEnd(subscription),
        stripeSubscriptionId: deleted ? null : subscription.id,
      });
      break;
    }
    default:
      handled = false;
  }

  await prisma.processedStripeEvent
    .create({ data: { id: event.id, type: event.type } })
    .catch(() => undefined); // a concurrent delivery already recorded it
  return { received: true, handled, type: event.type };
}
