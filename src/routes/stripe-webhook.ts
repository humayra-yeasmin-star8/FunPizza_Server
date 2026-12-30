import express, { Router } from "express"
import type Stripe from "stripe"

import { env } from "../config/env.js"
import { recordInvoice, stripe, syncSubscription } from "../lib/billing.js"

export const stripeWebhookRouter = Router()

/**
 * Stripe reports payments and subscription changes here. This is the only
 * place that turns Premium on; the success page can't. Errors answer 500, so
 * Stripe sends the event again later.
 */
stripeWebhookRouter.post(
  "/",
  // The signature covers the exact bytes sent, so don't parse the JSON first.
  express.raw({ type: "application/json" }),
  async (req, res) => {
    let event: Stripe.Event
    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        req.headers["stripe-signature"] ?? "",
        env.stripeWebhookSecret
      )
    } catch {
      res.status(400).json({ message: "Invalid signature" })
      return
    }

    switch (event.type) {
      case "invoice.paid":
      case "invoice.payment_failed": {
        const { id, customer } = event.data.object
        if (id) await recordInvoice(id)
        await syncFor(customer)
        break
      }
      case "checkout.session.completed": {
        const { invoice, customer } = event.data.object
        const invoiceId = typeof invoice === "string" ? invoice : invoice?.id
        await syncFor(customer)
        if (invoiceId) await recordInvoice(invoiceId)
        break
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        await syncFor(event.data.object.customer)
        break
    }
    res.json({ received: true })
  }
)

async function syncFor(customer: string | { id: string } | null) {
  const id = typeof customer === "string" ? customer : customer?.id
  if (id) await syncSubscription(id)
}
