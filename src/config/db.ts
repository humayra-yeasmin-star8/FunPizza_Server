import { MongoClient, type ObjectId } from "mongodb"

import { env } from "./env.js"

export type Role = "vendor" | "customer" | "admin"

/** Better Auth creates users in the client app. Only admins change them here. */
export type UserDoc = {
  _id: ObjectId
  name: string
  email: string
  emailVerified?: boolean
  image?: string | null
  role?: Role
  isBlocked?: boolean
  /** The restaurant's name, for vendors only. */
  businessName?: string | null
  /** A vendor's plan. Only Stripe's webhooks change it. */
  subscriptionPlan?: "free" | "premium" | null
  subscriptionExpiresAt?: Date | null
  /** The rest is copied from Stripe and never sent to the browser. */
  stripeCustomerId?: string
  stripeSubscriptionId?: string
  subscriptionStatus?: string
  subscriptionCancels?: boolean
  createdAt: Date
}

export const menuCategories = [
  "classic",
  "vegetarian",
  "meat-lovers",
  "specialty",
  "sides",
  "beverages",
] as const
export type MenuCategory = (typeof menuCategories)[number]

export const menuStatuses = [
  "pending",
  "approved",
  "rejected",
  "inactive",
] as const
export type MenuStatus = (typeof menuStatuses)[number]

export type MenuDoc = {
  _id: ObjectId
  itemName: string
  description: string
  price: number
  category: MenuCategory
  /** Photo addresses. The first one is the main photo. */
  images?: string[]
  location?: string
  ingredients?: string[]
  bestSeller?: boolean
  spicy?: boolean
  veg?: boolean
  /** Who submitted it. Missing on PizzaHub's own items. */
  vendorId?: ObjectId
  /**
   * New items are "pending" until an admin reviews them. "approved" items are
   * on the menu, and "inactive" ones are approved but switched off.
   */
  status?: MenuStatus
  /** Off only because the vendor's plan has no room. Premium turns it on. */
  pausedByPlan?: boolean
  createdAt: Date
  updatedAt: Date
}

/** Only these items may be shown to the public. */
export const publishedMenu = { status: "approved" } as const

export type TransactionStatus = "pending" | "paid" | "failed"

/** A vendor's payment for a subscription plan. */
export type TransactionDoc = {
  _id: ObjectId
  vendorId: ObjectId
  plan: string
  amount: number
  /** Such as "usd". */
  currency: string
  /** Null for renewals, which don't go through Stripe Checkout. */
  stripeSessionId: string | null
  stripeSubscriptionId: string | null
  /** Stops one payment from being saved twice. */
  stripeInvoiceId: string
  status: TransactionStatus
  createdAt: Date
}

export const orderStatuses = [
  "pending",
  "accepted",
  "rejected",
  "cancelled",
] as const
export type OrderStatus = (typeof orderStatuses)[number]

/** Orders still going ahead. Only one per customer, item and date. */
export const activeOrderStatuses = ["pending", "accepted"] as const

export type OrderDoc = {
  _id: ObjectId
  customerId: ObjectId
  vendorId: ObjectId
  itemId: ObjectId
  /** Name and price when ordered, in case the menu item changes later. */
  itemName: string
  price: number
  /** The day only, as YYYY-MM-DD. */
  deliveryDate: string
  deliveryAddress: string
  message: string
  status: OrderStatus
  createdAt: Date
  updatedAt: Date
}

// The driver connects on the first query and then reuses the connection.
const client = new MongoClient(env.mongodbUri)
const db = client.db(env.dbName)

export const users = db.collection<UserDoc>("users")
export const menu = db.collection<MenuDoc>("menuItems")
export const transactions = db.collection<TransactionDoc>("transactions")
export const orders = db.collection<OrderDoc>("orders")

/** Has the database itself refuse duplicates. */
export async function createIndexes() {
  await Promise.all([
    orders.createIndex(
      { customerId: 1, itemId: 1, deliveryDate: 1 },
      {
        name: "one_active_order",
        unique: true,
        partialFilterExpression: { status: { $in: [...activeOrderStatuses] } },
      }
    ),
    transactions.createIndex(
      { stripeInvoiceId: 1 },
      {
        name: "one_per_invoice",
        unique: true,
        partialFilterExpression: { stripeInvoiceId: { $exists: true } },
      }
    ),
    users.createIndex(
      { stripeCustomerId: 1 },
      {
        name: "one_per_customer",
        unique: true,
        partialFilterExpression: { stripeCustomerId: { $exists: true } },
      }
    ),
  ])
}
