import { Router } from "express"
import { ObjectId, type Filter } from "mongodb"

import { menu, menuStatuses, type MenuDoc } from "../../config/db.js"
import { readMenuInput } from "../../lib/menu-input.js"
import { activateItem, FREE_ACTIVE_ITEMS } from "../../lib/plans.js"
import { contains, paginate, parseId, text } from "../../lib/query.js"

export const vendorMenuRouter = Router()

function toItem(item: MenuDoc) {
  return {
    id: item._id,
    name: item.itemName,
    description: item.description,
    price: item.price,
    category: item.category,
    image: item.images?.[0] ?? null,
    images: item.images ?? [],
    location: item.location || null,
    ingredients: item.ingredients ?? [],
    status: item.status ?? null,
    pausedByPlan: item.pausedByPlan ?? false,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }
}

// Every query below includes the vendor's ID, so other vendors' items look
// exactly like items that don't exist.

vendorMenuRouter.get("/", async (req, res) => {
  const filter: Filter<MenuDoc> = { vendorId: req.user!._id }
  const status = menuStatuses.find((item) => item === req.query.status)
  if (status) filter.status = status
  const search = text(req.query.search)
  if (search) filter.itemName = contains(search)

  const total = await menu.countDocuments(filter)
  const { page, pages, skip, limit } = paginate(req.query.page, total)
  const items = await menu
    .find(filter)
    .sort({ createdAt: -1, _id: 1 })
    .skip(skip)
    .limit(limit)
    .toArray()

  res.json({ items: items.map(toItem), total, page, pages })
})

vendorMenuRouter.get("/:id", async (req, res) => {
  const _id = parseId(req.params.id, res)
  if (!_id) return

  const item = await menu.findOne({ _id, vendorId: req.user!._id })
  if (!item) {
    res.status(404).json({ message: "Menu item not found" })
    return
  }
  res.json(toItem(item))
})

/** Add an item. It stays off the menu until an admin approves it. */
vendorMenuRouter.post("/", async (req, res) => {
  const input = readMenuInput(req.body)
  if (typeof input === "string") {
    res.status(400).json({ message: input })
    return
  }
  if (!input.images) {
    res.status(400).json({ message: "Add a photo of the item" })
    return
  }

  const now = new Date()
  const item: MenuDoc = {
    _id: new ObjectId(),
    ...input,
    vendorId: req.user!._id,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  }
  await menu.insertOne(item)
  res.status(201).json({
    id: item._id,
    message: `${item.itemName} was sent to an admin for approval`,
  })
})

/**
 * Change an item's details. Leave `images` out to keep the photos. An admin has
 * to approve the new version, or anything could be put on the menu this way.
 */
vendorMenuRouter.put("/:id", async (req, res) => {
  const _id = parseId(req.params.id, res)
  if (!_id) return

  const input = readMenuInput(req.body)
  if (typeof input === "string") {
    res.status(400).json({ message: input })
    return
  }

  const { matchedCount } = await menu.updateOne(
    { _id, vendorId: req.user!._id },
    {
      $set: {
        ...input,
        status: "pending",
        updatedAt: new Date(),
      },
      $unset: { pausedByPlan: "" },
    }
  )
  if (matchedCount === 0) {
    res.status(404).json({ message: "Menu item not found" })
    return
  }
  res.json({ message: `${input.itemName} was sent to an admin for approval` })
})

/** Switch an approved item on or off: `{ "isActive": true }`. */
vendorMenuRouter.patch("/:id", async (req, res) => {
  const _id = parseId(req.params.id, res)
  if (!_id) return

  const isActive: unknown = req.body?.isActive
  if (typeof isActive !== "boolean") {
    res.status(400).json({ message: "isActive must be true or false" })
    return
  }

  const item = await menu.findOne({ _id, vendorId: req.user!._id })
  if (!item) {
    res.status(404).json({ message: "Menu item not found" })
    return
  }
  if (item.status !== "approved" && item.status !== "inactive") {
    res.status(409).json({ message: "An admin has to approve this item first" })
    return
  }

  if (!isActive) {
    await menu.updateOne(
      { _id, status: { $in: ["approved", "inactive"] } },
      {
        $set: { status: "inactive", updatedAt: new Date() },
        $unset: { pausedByPlan: "" },
      }
    )
  } else if (!(await activateItem(item))) {
    res.status(409).json({
      message: `The Free plan includes ${FREE_ACTIVE_ITEMS} active items. Turn one off, or upgrade to Premium.`,
    })
    return
  }
  res.json({
    message: `${item.itemName} is now ${isActive ? "on" : "off"} the menu`,
  })
})

vendorMenuRouter.delete("/:id", async (req, res) => {
  const _id = parseId(req.params.id, res)
  if (!_id) return

  const { deletedCount } = await menu.deleteOne({
    _id,
    vendorId: req.user!._id,
  })
  if (deletedCount === 0) {
    res.status(404).json({ message: "Menu item not found" })
    return
  }
  res.json({ message: "Menu item deleted" })
})
