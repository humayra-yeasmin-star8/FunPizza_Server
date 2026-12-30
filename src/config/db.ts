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
  createdAt: Date
}

export const menuCategories = ["pizzas", "drinks", "sides"] as const
export type MenuCategory = (typeof menuCategories)[number]

export type MenuStatus = "pending" | "approved" | "rejected"

export type MenuDoc = {
  _id: ObjectId
  name: string
  description: string
  price: number
  category: MenuCategory
  image?: string
  location?: string
  ingredients?: string[]
  bestSeller?: boolean
  spicy?: boolean
  veg?: boolean
  /** Who submitted it. Missing on PizzaHub's own items. */
  vendorId?: ObjectId
  /** New items start as "pending" until an admin reviews them. */
  status?: MenuStatus
  /** Approved items can be switched off without rejecting them. */
  isActive?: boolean
  /** Off only because the vendor's plan has no room. Premium turns it on. */
  pausedByPlan?: boolean
  createdAt: Date
  updatedAt: Date
}

/** Only these items may be shown to the public. */
export const publishedMenu = { status: "approved", isActive: true } as const

export type TransactionStatus = "pending" | "paid" | "failed"

/** A vendor's payment for a subscription plan. */
export type TransactionDoc = {
  _id: ObjectId
  vendorId: ObjectId
  plan: string
  amount: number
  status: TransactionStatus
  createdAt: Date
  stripeInvoiceId?: string
}

/** A vendor's Premium subscription, copied from Stripe. */
export type SubscriptionDoc = {
  /** The vendor's user ID, so each vendor has one record at most. */
  _id: ObjectId
  stripeCustomerId: string
  /** The rest is missing until they first subscribe. */
  stripeSubscriptionId?: string
  status?: string
  currentPeriodEnd?: Date
  cancelsAtPeriodEnd?: boolean
  updatedAt: Date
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
  menuItemId: ObjectId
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
export const subscriptions = db.collection<SubscriptionDoc>("subscriptions")
export const orders = db.collection<OrderDoc>("orders")

/** Has the database itself refuse duplicates. */
export async function createIndexes() {
  await Promise.all([
    orders.createIndex(
      { customerId: 1, menuItemId: 1, deliveryDate: 1 },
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
    subscriptions.createIndex(
      { stripeCustomerId: 1 },
      { name: "one_per_customer", unique: true }
    ),
  ])
}
