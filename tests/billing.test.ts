// Billing: Stripe webhooks are the only thing that changes a plan (signature
// verified, each event applied once); dev mode simulates the flow locally.

import Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as checkout } from "@/app/api/billing/checkout/route";
import { POST as portal } from "@/app/api/billing/portal/route";
import { POST as webhook } from "@/app/api/billing/webhook/route";
import { getBillingConfig } from "@/lib/billing";
import { prisma } from "@/lib/db";
import { authedRequest, createTestUser } from "./helpers/auth";

const SECRET = "whsec_test_secret_for_margidoc";
const noCtx = { params: Promise.resolve({}) };
const stripe = new Stripe("sk_test_unused");

function signed(event: object, secret = SECRET) {
  const payload = JSON.stringify(event);
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret });
  return new Request("http://test/api/billing/webhook", {
    method: "POST",
    headers: { "stripe-signature": header, "content-type": "application/json" },
    body: payload,
  });
}

let eventCounter = 0;
const event = (type: string, object: object) => ({
  id: `evt_test_${++eventCounter}_${Date.now()}`,
  object: "event",
  type,
  api_version: "2025-10-29.clover",
  created: Math.floor(Date.now() / 1000),
  data: { object },
});

const saved = { ...process.env };
beforeEach(() => {
  process.env.STRIPE_WEBHOOK_SECRET = SECRET;
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_PRICE_PRO;
});
afterEach(() => {
  process.env = { ...saved };
});

describe("Stripe webhook", () => {
  it("upgrades on checkout.session.completed and is idempotent", async () => {
    const user = await createTestUser();
    const completed = event("checkout.session.completed", {
      id: "cs_test_1",
      object: "checkout.session",
      mode: "subscription",
      client_reference_id: user.id,
      customer: "cus_test_1",
      subscription: "sub_test_1",
    });
    const res = await webhook(signed(completed), noCtx);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ received: true, handled: true });
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row).toMatchObject({
      plan: "PRO",
      stripeCustomerId: "cus_test_1",
      stripeSubscriptionId: "sub_test_1",
    });

    const again = await (await webhook(signed(completed), noCtx)).json();
    expect(again.duplicate).toBe(true);
  });

  it("follows subscription updates and cancellations", async () => {
    const user = await createTestUser();
    await prisma.user.update({ where: { id: user.id }, data: { stripeCustomerId: "cus_test_2" } });
    const periodEnd = Math.floor(Date.now() / 1000) + 30 * 86400;
    const subscription = (status: string) => ({
      id: "sub_test_2",
      object: "subscription",
      customer: "cus_test_2",
      status,
      metadata: {},
      items: { object: "list", data: [{ id: "si_1", current_period_end: periodEnd }] },
    });

    await webhook(signed(event("customer.subscription.updated", subscription("active"))), noCtx);
    let row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.plan).toBe("PRO");
    expect(row.currentPeriodEnd?.getTime()).toBe(periodEnd * 1000);

    await webhook(signed(event("customer.subscription.updated", subscription("past_due"))), noCtx);
    row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row).toMatchObject({ plan: "PRO", subscriptionStatus: "past_due" }); // grace while Stripe retries

    await webhook(signed(event("customer.subscription.updated", subscription("unpaid"))), noCtx);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).plan).toBe("FREE");

    await webhook(signed(event("customer.subscription.updated", subscription("active"))), noCtx);
    await webhook(signed(event("customer.subscription.deleted", subscription("canceled"))), noCtx);
    row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row).toMatchObject({
      plan: "FREE",
      subscriptionStatus: "canceled",
      stripeSubscriptionId: null,
    });
  });

  it("rejects bad or missing signatures", async () => {
    const forged = await webhook(
      signed(event("checkout.session.completed", {}), "whsec_wrong"),
      noCtx,
    );
    expect(forged.status).toBe(400);
    const missing = await webhook(
      new Request("http://test/api/billing/webhook", { method: "POST", body: "{}" }),
      noCtx,
    );
    expect(missing.status).toBe(400);
  });

  it("ignores events it doesn't handle, and unknown customers", async () => {
    const other = await (
      await webhook(signed(event("invoice.paid", { id: "in_1", object: "invoice" })), noCtx)
    ).json();
    expect(other).toMatchObject({ received: true, handled: false });
    const stranger = await (
      await webhook(
        signed(
          event("customer.subscription.updated", {
            id: "sub_x",
            object: "subscription",
            customer: "cus_nobody",
            status: "active",
            metadata: {},
            items: { data: [] },
          }),
        ),
        noCtx,
      )
    ).json();
    expect(stranger.handled).toBe(false);
  });
});

describe("checkout", () => {
  it("dev mode upgrades instantly and 'manage' downgrades", async () => {
    expect(getBillingConfig().mode).toBe("dev");
    const user = await createTestUser();
    const res = await (
      await checkout(authedRequest(user, "/api/billing/checkout", { method: "POST" }), noCtx)
    ).json();
    expect(res).toMatchObject({ mode: "dev" });
    expect(res.url).toMatch(/\/account\?billing=success/);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).plan).toBe("PRO");

    const again = await checkout(
      authedRequest(user, "/api/billing/checkout", { method: "POST" }),
      noCtx,
    );
    expect(again.status).toBe(409);

    await portal(authedRequest(user, "/api/billing/portal", { method: "POST" }), noCtx);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).plan).toBe("FREE");
  });

  it("guests must sign up first; production without keys says billing is off", async () => {
    const guest = await createTestUser({ isGuest: true });
    expect(
      (await checkout(authedRequest(guest, "/api/billing/checkout", { method: "POST" }), noCtx))
        .status,
    ).toBe(403);

    process.env.BILLING_DEV_MODE = "false";
    const user = await createTestUser();
    const res = await checkout(
      authedRequest(user, "/api/billing/checkout", { method: "POST" }),
      noCtx,
    );
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("billing_not_configured");
  });
});
