import type { ObjectId } from "mongodb"
import Stripe from "stripe"

import { transactions, users, type UserDoc } from "../config/db.js"
import { env } from "../config/env.js"
import { isPaidStatus, pauseExtraItems, resumePausedItems } from "./plans.js"

export const stripe = new Stripe(env.stripeSecretKey)

/** The vendor's Stripe customer, created the first time they upgrade. */
export async function getCustomerId(vendor: UserDoc): Promise<string> {
  if (vendor.stripeCustomerId) return vendor.stripeCustomerId

  const vendorId = String(vendor._id)
  const customer = await stripe.customers.create(
    { email: vendor.email, name: vendor.name, metadata: { vendorId } },
    // Two clicks at once still make only one customer.
    { idempotencyKey: `customer-${vendorId}` }
  )
  await users.updateOne(
    { _id: vendor._id },
    { $set: { stripeCustomerId: customer.id } }
  )
  return customer.id
}

/**
 * Copies a customer's subscription from Stripe to the database. It always asks
 * Stripe for the current state, so late or repeated webhooks do no harm.
 */
export async function syncSubscription(customerId: string) {
  const vendor = await users.findOne({ stripeCustomerId: customerId })
  if (!vendor) return

  // Newest first. A paid one counts more than a newer unpaid one.
  const { data } = await stripe.subscriptions.list({
    customer: customerId,
    status: "all",
    limit: 10,
  })
  const current = data.find((item) => isPaidStatus(item.status)) ?? data[0]
  if (!current) return

  const periodEnd = current.items.data[0]?.current_period_end
  const paid = isPaidStatus(current.status)
  await users.updateOne(
    { _id: vendor._id },
    {
      $set: {
        subscriptionPlan: paid ? "premium" : "free",
        ...(periodEnd && { subscriptionExpiresAt: new Date(periodEnd * 1000) }),
        subscriptionStatus: current.status,
        subscriptionCancels:
          current.cancel_at_period_end || current.cancel_at !== null,
        stripeSubscriptionId: current.id,
      },
    }
  )

  if (paid) {
    await resumePausedItems(vendor._id)
  } else if (vendor.subscriptionPlan === "premium") {
    await pauseExtraItems(vendor._id)
  }
}

/** The Stripe Checkout payment that started a subscription. */
async function findSessionId(subscription: string): Promise<string | null> {
  const { data } = await stripe.checkout.sessions.list({
    subscription,
    limit: 1,
  })
  return data[0]?.id ?? null
}

/** Saves an invoice as one transaction, however often Stripe reports it. */
export async function recordInvoice(invoiceId: string) {
  const invoice = await stripe.invoices.retrieve(invoiceId)
  const vendorId = await findVendor(invoice.customer)
  if (!vendorId || invoice.total === 0) return

  const paid = invoice.status === "paid"
  if (!paid && !invoice.attempted) return

  const subscription = invoice.parent?.subscription_details?.subscription
  const stripeSubscriptionId =
    (typeof subscription === "string" ? subscription : subscription?.id) ?? null
  // Only the first payment goes through Checkout. Renewals are automatic.
  const stripeSessionId =
    stripeSubscriptionId && invoice.billing_reason === "subscription_create"
      ? await findSessionId(stripeSubscriptionId)
      : null

  await transactions.updateOne(
    { stripeInvoiceId: invoiceId },
    {
      $set: {
        // Stripe counts in cents.
        amount: (paid ? invoice.amount_paid : invoice.amount_due) / 100,
        status: paid ? "paid" : "failed",
        stripeSessionId,
      },
      $setOnInsert: {
        vendorId,
        plan: "premium",
        currency: invoice.currency,
        stripeSubscriptionId,
        createdAt: new Date(invoice.created * 1000),
      },
    },
    { upsert: true }
  )
}

async function findVendor(
  customer: Stripe.Invoice["customer"]
): Promise<ObjectId | null> {
  const id = typeof customer === "string" ? customer : customer?.id
  if (!id) return null
  const vendor = await users.findOne({ stripeCustomerId: id })
  return vendor?._id ?? null
}

let price: Promise<number | null> | undefined

/** The monthly price in dollars, as set in Stripe. */
export function getPrice(): Promise<number | null> {
  price ??= stripe.prices.retrieve(env.stripePriceId).then(
    ({ unit_amount }) => (unit_amount === null ? null : unit_amount / 100),
    (error) => {
      console.error("Couldn't load the Premium price", error)
      price = undefined
      return null
    }
  )
  return price
}
