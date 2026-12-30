import type { ObjectId } from "mongodb"

import {
  menu,
  publishedMenu,
  users,
  type MenuDoc,
  type UserDoc,
} from "../config/db.js"

/** How many active menu items a vendor can have without Premium. */
export const FREE_ACTIVE_ITEMS = 3

/** Stripe's statuses for a subscription that's paid for. */
const paidStatuses = ["active", "trialing"]

export function isPaidStatus(status: string | undefined) {
  return status !== undefined && paidStatuses.includes(status)
}

/** Whether a vendor has Premium, and its paid period hasn't run out. */
export function isPremium(vendor: UserDoc | null | undefined): boolean {
  return (
    vendor?.subscriptionPlan === "premium" &&
    Boolean(vendor.subscriptionExpiresAt) &&
    vendor.subscriptionExpiresAt! > new Date()
  )
}

export function countActiveItems(vendorId: ObjectId) {
  return menu.countDocuments({ vendorId, ...publishedMenu })
}

/** Whether a vendor's plan allows this many active items. */
async function planAllows(vendorId: ObjectId, activeItems: number) {
  if (activeItems <= FREE_ACTIVE_ITEMS) return true
  return isPremium(await users.findOne({ _id: vendorId }))
}

/**
 * Approves an item and puts it on the menu. Returns false and leaves it as it
 * was if the vendor's plan has no room for it.
 */
export async function activateItem(item: MenuDoc): Promise<boolean> {
  const { _id, vendorId } = item
  if (item.status === "approved") return true
  if (
    vendorId &&
    !(await planAllows(vendorId, (await countActiveItems(vendorId)) + 1))
  ) {
    return false
  }

  await menu.updateOne(
    { _id, status: item.status },
    {
      $set: { status: "approved", updatedAt: new Date() },
      $unset: { pausedByPlan: "" },
    }
  )

  // Two items turned on at the same moment could both pass the first check.
  if (
    vendorId &&
    !(await planAllows(vendorId, await countActiveItems(vendorId)))
  ) {
    await menu.updateOne({ _id }, { $set: { status: "inactive" } })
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
    { $set: { status: "inactive", pausedByPlan: true, updatedAt: new Date() } }
  )
}

/** Premium is back: turn on the items that were paused when it ended. */
export async function resumePausedItems(vendorId: ObjectId) {
  await menu.updateMany(
    { vendorId, pausedByPlan: true, status: "inactive" },
    {
      $set: { status: "approved", updatedAt: new Date() },
      $unset: { pausedByPlan: "" },
    }
  )
}
