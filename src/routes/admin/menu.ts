import { Router } from "express"
import type { Filter } from "mongodb"

import {
  menu,
  menuCategories,
  menuStatuses,
  users,
  type MenuDoc,
} from "../../config/db.js"
import { activateItem, FREE_ACTIVE_ITEMS } from "../../lib/plans.js"
import { displayName } from "../../lib/people.js"
import { contains, paginate, parseId, text } from "../../lib/query.js"

export const adminMenuRouter = Router()

adminMenuRouter.get("/", async (req, res) => {
  const filter: Filter<MenuDoc> = {}
  const search = text(req.query.search)
  if (search) {
    filter.$or = [
      { itemName: contains(search) },
      { location: contains(search) },
    ]
  }
  const category = menuCategories.find((item) => item === req.query.category)
  if (category) filter.category = category

  const status = menuStatuses.find((item) => item === req.query.status)
  if (status) filter.status = status

  const total = await menu.countDocuments(filter)
  const { page, pages, skip, limit } = paginate(req.query.page, total)
  const items = await menu
    .find(filter)
    .sort({ createdAt: -1, _id: 1 })
    .skip(skip)
    .limit(limit)
    .toArray()

  const vendorIds = items.flatMap((item) => item.vendorId ?? [])
  const vendors = await users.find({ _id: { $in: vendorIds } }).toArray()
  const vendorNames = new Map(
    vendors.map((vendor) => [String(vendor._id), displayName(vendor)])
  )

  res.json({
    items: items.map((item) => ({
      id: item._id,
      name: item.itemName,
      description: item.description,
      price: item.price,
      category: item.category,
      image: item.images?.[0] ?? null,
      location: item.location || null,
      status: item.status ?? null,
      vendor: vendorNames.get(String(item.vendorId)) ?? null,
      createdAt: item.createdAt,
    })),
    total,
    page,
    pages,
  })
})

/**
 * Review an item with `{ "status": "approved" | "rejected" }`, or switch an
 * approved one on and off with `{ "isActive": true | false }`.
 */
adminMenuRouter.patch("/:id", async (req, res) => {
  const _id = parseId(req.params.id, res)
  if (!_id) return

  const { status, isActive } = (req.body ?? {}) as Record<string, unknown>
  const item = await menu.findOne({ _id })
  if (!item) {
    res.status(404).json({ message: "Menu item not found" })
    return
  }

  const noRoom = `This vendor already has ${FREE_ACTIVE_ITEMS} active items and needs Premium for more`
  const updatedAt = new Date()
  // An admin's choice replaces a pause from the vendor's plan.
  const $unset = { pausedByPlan: "" } as const

  if (status === "rejected") {
    await menu.updateOne(
      { _id },
      { $set: { status, updatedAt }, $unset }
    )
    res.json({ message: `${item.itemName} was rejected` })
    return
  }

  if (status === "approved") {
    if (await activateItem(item)) {
      res.json({ message: `${item.itemName} was approved` })
      return
    }
    // The vendor can turn it on after making room, and Premium does it itself.
    await menu.updateOne({ _id }, {
      $set: { status: "inactive", pausedByPlan: true, updatedAt },
    })
    res.json({
      message: `${item.itemName} was approved but stays off the menu. ${noRoom}.`,
    })
    return
  }

  if (typeof isActive === "boolean") {
    if (item.status !== "approved" && item.status !== "inactive") {
      res.status(409).json({ message: "Approve this item first" })
      return
    }
    if (!isActive) {
      await menu.updateOne(
        { _id },
        { $set: { status: "inactive", updatedAt }, $unset }
      )
    } else if (!(await activateItem(item))) {
      res.status(409).json({ message: noRoom })
      return
    }
    res.json({
      message: `${item.itemName} is now ${isActive ? "on" : "off"} the menu`,
    })
    return
  }

  res.status(400).json({ message: "Send a valid status or isActive value" })
})

adminMenuRouter.delete("/:id", async (req, res) => {
  const _id = parseId(req.params.id, res)
  if (!_id) return

  const { deletedCount } = await menu.deleteOne({ _id })
  if (deletedCount === 0) {
    res.status(404).json({ message: "Menu item not found" })
    return
  }
  res.json({ message: "Menu item deleted" })
})
