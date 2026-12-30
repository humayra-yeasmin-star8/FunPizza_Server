import type { ObjectId } from "mongodb"

import {
  menu,
  publishedMenu,
  subscriptions,
  type SubscriptionDoc,
} from "../config/db.js"

/** How many active menu items a vendor can have without Premium. */
export const FREE_ACTIVE_ITEMS = 3

/** Stripe's statuses for a subscription that's paid for. */
export function isPaidStatus(status: string | undefined) {
  return status === "active" || status === "trialing"
}

/** Premium needs a paid subscription whose paid period hasn't run out. */
export function isPremium(subscription: SubscriptionDoc | null): boolean {
  return (
    isPaidStatus(subscription?.status) &&
    subscription?.currentPeriodEnd !== undefined &&
    subscription.currentPeriodEnd > new Date()
  )
}

export function countActiveItems(vendorId: ObjectId) {
  return menu.countDocuments({ vendorId, ...publishedMenu })
}

/** Whether a vendor's plan has room for one more active item. */
export async function canActivateItem(vendorId: ObjectId): Promise<boolean> {
  const subscription = await subscriptions.findOne({ _id: vendorId })
  return (
    isPremium(subscription) ||
    (await countActiveItems(vendorId)) < FREE_ACTIVE_ITEMS
  )
}

/** Premium ended: keep the oldest items active and pause the rest. */
export async function pauseExtraItems(vendorId: ObjectId) {
  const extra = await menu
    .find({ vendorId, ...publishedMenu })
    .sort({ createdAt: 1, _id: 1 })
    .skip(FREE_ACTIVE_ITEMS)
    .toArray()
  await menu.updateMany(
    { _id: { $in: extra.map((item) => item._id) } },
    { $set: { isActive: false, pausedByPlan: true, updatedAt: new Date() } }
  )
}

/** Premium is back: turn on the items that were paused when it ended. */
export async function resumePausedItems(vendorId: ObjectId) {
  await menu.updateMany(
    { vendorId, pausedByPlan: true, status: "approved" },
    {
      $set: { isActive: true, updatedAt: new Date() },
      $unset: { pausedByPlan: "" },
    }
  )
}
