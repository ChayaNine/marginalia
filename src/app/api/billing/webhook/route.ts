// POST /api/billing/webhook — Stripe events (signature-verified, applied once each).
// Point a Stripe webhook endpoint at https://<your domain>/api/billing/webhook with
// checkout.session.completed and customer.subscription.created/updated/deleted.

import { handleStripeWebhook } from "@/lib/billing";
import { json, withErrorHandling } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const POST = withErrorHandling(async (request) => {
  // The signature covers the exact bytes, so read the raw body (never re-serialise JSON).
  const raw = await request.text();
  return json(await handleStripeWebhook(raw, request.headers.get("stripe-signature")));
});
