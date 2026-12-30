import { Router } from "express"
import type { Filter } from "mongodb"

import {
  menu,
  menuCategories,
  users,
  type MenuDoc,
  type MenuStatus,
} from "../../config/db.js"
import { activateItem, FREE_ACTIVE_ITEMS } from "../../lib/plans.js"
import { contains, paginate, parseId, text } from "../../lib/query.js"

export const adminMenuRouter = Router()

const statuses: MenuStatus[] = ["pending", "approved", "rejected"]

adminMenuRouter.get("/", async (req, res) => {
  const filter: Filter<MenuDoc> = {}
  const search = text(req.query.search)
  if (search) {
    filter.$or = [{ name: contains(search) }, { location: contains(search) }]
  }
  const category = menuCategories.find((item) => item === req.query.category)
  if (category) filter.category = category

  if (req.query.status === "inactive") {
    filter.status = "approved"
    filter.isActive = false
  } else {
    const status = statuses.find((item) => item === req.query.status)
    if (status) filter.status = status
  }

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
    vendors.map((vendor) => [String(vendor._id), vendor.name])
  )

  res.json({
    items: items.map((item) => ({
      id: item._id,
      name: item.name,
      description: item.description,
      price: item.price,
      category: item.category,
      image: item.image || null,
      location: item.location || null,
      status: item.status ?? null,
      isActive: item.isActive ?? false,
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
      { $set: { status, isActive: false, updatedAt }, $unset }
    )
    res.json({ message: `${item.name} was rejected` })
    return
  }

  if (status === "approved") {
    await menu.updateOne({ _id }, { $set: { status, updatedAt } })
    if (await activateItem(item)) {
      res.json({ message: `${item.name} was approved` })
      return
    }
    // The vendor can turn it on after making room, and Premium does it itself.
    await menu.updateOne({ _id }, { $set: { pausedByPlan: true } })
    res.json({
      message: `${item.name} was approved but stays off the menu. ${noRoom}.`,
    })
    return
  }

  if (typeof isActive === "boolean") {
    if (item.status !== "approved") {
      res.status(409).json({ message: "Approve this item first" })
      return
    }
    if (!isActive) {
      await menu.updateOne({ _id }, { $set: { isActive, updatedAt }, $unset })
    } else if (!(await activateItem(item))) {
      res.status(409).json({ message: noRoom })
      return
    }
    res.json({
      message: `${item.name} is now ${isActive ? "on" : "off"} the menu`,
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
