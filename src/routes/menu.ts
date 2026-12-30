import { Router } from "express"
import type { Filter, Sort } from "mongodb"

import {
  menu,
  menuCategories,
  publishedMenu,
  users,
  type MenuDoc,
} from "../config/db.js"
import { premiumVendorIds } from "../lib/plans.js"
import { parseId, text } from "../lib/query.js"

export const menuRouter = Router()

// Ending on _id keeps the order the same when two items tie.
const sorts = new Map<unknown, Sort>([
  ["price-asc", { price: 1, _id: 1 }],
  ["price-desc", { price: -1, _id: 1 }],
])
const defaultSort: Sort = { bestSeller: -1, name: 1, _id: 1 }

function publicItem(item: MenuDoc, premiumVendors: Set<string>) {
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
    /** Sold by a Premium vendor. */
    featured: premiumVendors.has(String(item.vendorId)),
  }
}

/**
 * The public menu. Unknown filter values are ignored. Premium vendors' items
 * come first, unless the customer sorts by price.
 */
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

  const [docs, locations, premiumVendors] = await Promise.all([
    menu
      .find(filter)
      .sort(sorts.get(sort) ?? defaultSort)
      .toArray(),
    menu.distinct("location", publishedMenu),
    premiumVendorIds(),
  ])

  const items = docs.map((item) => publicItem(item, premiumVendors))
  if (!sorts.has(sort)) {
    items.sort((a, b) => Number(b.featured) - Number(a.featured))
  }

  res.json({
    items,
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
  const [vendor, premiumVendors] = await Promise.all([
    item.vendorId
      ? users.findOne({ _id: item.vendorId, role: "vendor" })
      : null,
    premiumVendorIds(),
  ])

  res.json({
    ...publicItem(item, premiumVendors),
    ingredients: item.ingredients ?? [],
    vendor:
      vendor && !vendor.isBlocked
        ? { id: vendor._id, name: vendor.name }
        : null,
  })
})
