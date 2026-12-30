import { Router } from "express"
import type { Filter, Sort } from "mongodb"

import {
  menu,
  menuCategories,
  publishedMenu,
  users,
  type MenuDoc,
} from "../config/db.js"
import { parseId, text } from "../lib/query.js"

export const menuRouter = Router()

// Ending on _id keeps the order the same when two items tie.
const sorts = new Map<unknown, Sort>([
  ["price-asc", { price: 1, _id: 1 }],
  ["price-desc", { price: -1, _id: 1 }],
])
const defaultSort: Sort = { bestSeller: -1, name: 1, _id: 1 }

function publicItem(item: MenuDoc) {
  return {
    id: item._id,
    name: item.name,
    description: item.description,
    price: item.price,
    category: item.category,
    image: item.image || null,
    location: item.location || null,
    bestSeller: item.bestSeller ?? false,
    spicy: item.spicy ?? false,
    veg: item.veg ?? false,
  }
}

/** The public menu. Unknown filter values are ignored. */
menuRouter.get("/", async (req, res) => {
  const { category, sort } = req.query

  const filter: Filter<MenuDoc> = { ...publishedMenu }
  if (category === "best-sellers") {
    filter.bestSeller = true
  } else {
    const match = menuCategories.find((item) => item === category)
    if (match) filter.category = match
  }
  const location = text(req.query.location)
  if (location) filter.location = location

  const [items, locations] = await Promise.all([
    menu
      .find(filter)
      .sort(sorts.get(sort) ?? defaultSort)
      .toArray(),
    menu.distinct("location", publishedMenu),
  ])

  res.json({
    items: items.map(publicItem),
    locations: locations.filter(Boolean).sort(),
  })
})

/** One item. `vendor` is null if nobody can take orders for it. */
menuRouter.get("/:id", async (req, res) => {
  const _id = parseId(req.params.id, res)
  if (!_id) return

  const item = await menu.findOne({ _id, ...publishedMenu })
  if (!item) {
    res.status(404).json({ message: "Menu item not found" })
    return
  }
  const vendor = item.vendorId
    ? await users.findOne({ _id: item.vendorId, role: "vendor" })
    : null

  res.json({
    ...publicItem(item),
    ingredients: item.ingredients ?? [],
    vendor:
      vendor && !vendor.isBlocked
        ? { id: vendor._id, name: vendor.name }
        : null,
  })
})
