import type { ObjectId } from "mongodb"

import {
  menu,
  publishedMenu,
  subscriptions,
  type MenuDoc,
  type SubscriptionDoc,
} from "../config/db.js"

/** How many active menu items a vendor can have without Premium. */
export const FREE_ACTIVE_ITEMS = 3

/** Stripe's statuses for a subscription that's paid for. */
const paidStatuses = ["active", "trialing"]

export function isPaidStatus(status: string | undefined) {
  return status !== undefined && paidStatuses.includes(status)
}

/** Premium needs a paid subscription whose paid period hasn't run out. */
export function isPremium(subscription: SubscriptionDoc | null): boolean {
  return (
    isPaidStatus(subscription?.status) &&
    subscription?.currentPeriodEnd !== undefined &&
    subscription.currentPeriodEnd > new Date()
  )
}

/** Every vendor with Premium right now. The same rule as `isPremium`. */
export async function premiumVendorIds(): Promise<Set<string>> {
  const premium = await subscriptions
    .find({
      status: { $in: paidStatuses },
      currentPeriodEnd: { $gt: new Date() },
    })
    .toArray()
  return new Set(premium.map((subscription) => String(subscription._id)))
}

export function countActiveItems(vendorId: ObjectId) {
  return menu.countDocuments({ vendorId, ...publishedMenu })
}

/** Whether a vendor's plan allows this many active items. */
async function planAllows(vendorId: ObjectId, activeItems: number) {
  if (activeItems <= FREE_ACTIVE_ITEMS) return true
  return isPremium(await subscriptions.findOne({ _id: vendorId }))
}

/**
 * Puts an approved item on the menu. Returns false and leaves it off if the
 * vendor's plan has no room for it.
 */
export async function activateItem(item: MenuDoc): Promise<boolean> {
  const { _id, vendorId } = item
  if (item.isActive) return true
  if (
    vendorId &&
    !(await planAllows(vendorId, (await countActiveItems(vendorId)) + 1))
  ) {
    return false
  }

  await menu.updateOne(
    { _id, status: "approved" },
    {
      $set: { isActive: true, updatedAt: new Date() },
      $unset: { pausedByPlan: "" },
    }
  )

  // Two items turned on at the same moment could both pass the first check.
  if (
    vendorId &&
    !(await planAllows(vendorId, await countActiveItems(vendorId)))
  ) {
    await menu.updateOne({ _id }, { $set: { isActive: false } })
    return false
  }
  return true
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
