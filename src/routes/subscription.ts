import { Router } from "express"

import { transactions, users } from "../config/db.js"
import { env } from "../config/env.js"
import {
  getCustomerId,
  getPrice,
  stripe,
  syncSubscription,
} from "../lib/billing.js"
import { countActiveItems, FREE_ACTIVE_ITEMS, isPremium } from "../lib/plans.js"
import { requireRole, verifyToken } from "../middleware/auth.js"

export const subscriptionRouter = Router()

// The vendor always comes from the token, never from the request, so nobody
// can start or change a subscription for someone else.
subscriptionRouter.use(verifyToken, requireRole("vendor"))

/** The signed-in vendor's plan. */
subscriptionRouter.get("/", async (req, res) => {
  const vendor = req.user!
  const vendorId = vendor._id
  const [activeItems, lastPayment, price] = await Promise.all([
    countActiveItems(vendorId),
    transactions.findOne(
      { vendorId, status: "paid" },
      { sort: { createdAt: -1 } }
    ),
    getPrice(),
  ])

  res.json({
    isPremium: isPremium(vendor),
    status: vendor.subscriptionStatus ?? null,
    currentPeriodEnd: vendor.subscriptionExpiresAt ?? null,
    cancelsAtPeriodEnd: vendor.subscriptionCancels ?? false,
    activeItems,
    freeActiveItems: FREE_ACTIVE_ITEMS,
    price,
    lastPayment: lastPayment
      ? { amount: lastPayment.amount, createdAt: lastPayment.createdAt }
      : null,
  })
})

/** Starts an upgrade and answers with the Stripe page to pay on. */
subscriptionRouter.post("/checkout", async (req, res) => {
  const vendor = req.user!
  const customer = await getCustomerId(vendor)

  // Ask Stripe first, in case a webhook hasn't arrived yet.
  await syncSubscription(customer)
  const current = await users.findOne({ _id: vendor._id })
  if (isPremium(current)) {
    res.status(409).json({ message: "You already have Premium" })
    return
  }

  // A renewal failed: pay that bill instead of starting a second subscription.
  const status = current?.subscriptionStatus ?? ""
  if (["past_due", "unpaid", "incomplete"].includes(status)) {
    const { data } = await stripe.invoices.list({
      customer,
      status: "open",
      limit: 1,
    })
    if (data[0]?.hosted_invoice_url) {
      res.json({ url: data[0].hosted_invoice_url })
      return
    }
  }

  // Close payment pages left open in other tabs, so nobody pays twice.
  const open = await stripe.checkout.sessions.list({ customer, status: "open" })
  for (const session of open.data) {
    await stripe.checkout.sessions.expire(session.id)
  }

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: String(vendor._id),
    line_items: [{ price: env.stripePriceId, quantity: 1 }],
    // Bank payments can fail days later, after the subscription has started.
    allowed_payment_method_types: ["card"],
    wallet_options: { link: { display: "never" } },
    // Always charge the price in dollars, as shown and saved by PizzaHub.
    adaptive_pricing: { enabled: false },
    success_url: `${env.clientUrl}/payment/success`,
    cancel_url: `${env.clientUrl}/payment/cancel`,
  })
  res.json({ url: session.url })
})

/**
 * Send `{ "cancel": true }` to stop renewing. Premium stays until the paid
 * period ends. Send `false` before then to keep it.
 */
subscriptionRouter.patch("/", async (req, res) => {
  const { cancel } = (req.body ?? {}) as Record<string, unknown>
  if (typeof cancel !== "boolean") {
    res.status(400).json({ message: "Send cancel as true or false" })
    return
  }

  const vendor = req.user!
  const { stripeCustomerId, stripeSubscriptionId } = vendor
  if (!isPremium(vendor) || !stripeCustomerId || !stripeSubscriptionId) {
    res.status(409).json({ message: "You don't have Premium right now" })
    return
  }

  await stripe.subscriptions.update(stripeSubscriptionId, {
    cancel_at_period_end: cancel,
  })
  await syncSubscription(stripeCustomerId)
  res.json({
    message: cancel
      ? "Premium won't renew. You can use it until the paid period ends."
      : "Premium will keep renewing",
  })
})
