import type { ObjectId } from "mongodb"
import Stripe from "stripe"

import { subscriptions, transactions, type UserDoc } from "../config/db.js"
import { env } from "../config/env.js"
import { isPaidStatus, pauseExtraItems, resumePausedItems } from "./plans.js"

export const stripe = new Stripe(env.stripeSecretKey)

const PLAN_NAME = "Premium monthly"

/** The vendor's Stripe customer, created the first time they upgrade. */
export async function getCustomerId(vendor: UserDoc): Promise<string> {
  const saved = await subscriptions.findOne({ _id: vendor._id })
  if (saved) return saved.stripeCustomerId

  const vendorId = String(vendor._id)
  const customer = await stripe.customers.create(
    { email: vendor.email, name: vendor.name, metadata: { vendorId } },
    // Two clicks at once still make only one customer.
    { idempotencyKey: `customer-${vendorId}` }
  )
  await subscriptions.updateOne(
    { _id: vendor._id },
    { $setOnInsert: { stripeCustomerId: customer.id, updatedAt: new Date() } },
    { upsert: true }
  )
  return customer.id
}

/**
 * Copies a customer's subscription from Stripe to the database. It always asks
 * Stripe for the current state, so late or repeated webhooks do no harm.
 */
export async function syncSubscription(customerId: string) {
  const saved = await subscriptions.findOne({ stripeCustomerId: customerId })
  if (!saved) return

  // Newest first. A paid one counts more than a newer unpaid one.
  const { data } = await stripe.subscriptions.list({
    customer: customerId,
    status: "all",
    limit: 10,
  })
  const current = data.find((item) => isPaidStatus(item.status)) ?? data[0]
  if (!current) return

  const periodEnd = current.items.data[0]?.current_period_end
  await subscriptions.updateOne(
    { _id: saved._id },
    {
      $set: {
        stripeSubscriptionId: current.id,
        status: current.status,
        cancelsAtPeriodEnd:
          current.cancel_at_period_end || current.cancel_at !== null,
        ...(periodEnd && { currentPeriodEnd: new Date(periodEnd * 1000) }),
        updatedAt: new Date(),
      },
    }
  )

  if (isPaidStatus(current.status)) {
    await resumePausedItems(saved._id)
  } else if (isPaidStatus(saved.status)) {
    await pauseExtraItems(saved._id)
  }
}

/** Saves an invoice as one transaction, however often Stripe reports it. */
export async function recordInvoice(invoiceId: string) {
  const invoice = await stripe.invoices.retrieve(invoiceId)
  const vendorId = await findVendor(invoice.customer)
  if (!vendorId || invoice.total === 0) return

  const paid = invoice.status === "paid"
  if (!paid && !invoice.attempted) return

  await transactions.updateOne(
    { stripeInvoiceId: invoiceId },
    {
      $set: {
        // Stripe counts in cents.
        amount: (paid ? invoice.amount_paid : invoice.amount_due) / 100,
        status: paid ? "paid" : "failed",
      },
      $setOnInsert: {
        vendorId,
        plan: PLAN_NAME,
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
  const saved = await subscriptions.findOne({ stripeCustomerId: id })
  return saved?._id ?? null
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
