import { Router } from "express"
import type { Filter, Sort } from "mongodb"

import {
  menu,
  menuCategories,
  publishedMenu,
  users,
  type MenuDoc,
  type UserDoc,
} from "../config/db.js"
import { displayName } from "../lib/people.js"
import { isPremium } from "../lib/plans.js"
import { contains, parseId, price, text } from "../lib/query.js"

export const menuRouter = Router()

// Ending on _id keeps the order the same when two items tie.
const sorts = new Map<unknown, Sort>([
  ["price-asc", { price: 1, _id: 1 }],
  ["price-desc", { price: -1, _id: 1 }],
])
const defaultSort: Sort = { bestSeller: -1, itemName: 1, _id: 1 }

/** `vendor` is null if nobody can take orders for the item. */
function publicItem(item: MenuDoc, vendor: UserDoc | null | undefined) {
  return {
    id: item._id,
    name: item.itemName,
    description: item.description,
    price: item.price,
    category: item.category,
    image: item.images?.[0] ?? null,
    location: item.location || null,
    bestSeller: item.bestSeller ?? false,
    spicy: item.spicy ?? false,
    veg: item.veg ?? false,
    vendor:
      vendor && !vendor.isBlocked
        ? { id: vendor._id, name: displayName(vendor) }
        : null,
    /** Sold by a Premium vendor. */
    featured: isPremium(vendor),
  }
}

/** Words must all appear, in any order: in the name, text or ingredients. */
function searchFilter(search: string): Filter<MenuDoc>[] {
  return search.split(/\s+/).map((word) => ({
    $or: [
      { itemName: contains(word) },
      { description: contains(word) },
      { ingredients: contains(word) },
      { location: contains(word) },
    ],
  }))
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
  const search = text(req.query.search)
  if (search) filter.$and = searchFilter(search)
  const minPrice = price(req.query.minPrice)
  const maxPrice = price(req.query.maxPrice)
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.price = {
      ...(minPrice !== undefined && { $gte: minPrice }),
      ...(maxPrice !== undefined && { $lte: maxPrice }),
    }
  }

  const [docs, locations] = await Promise.all([
    menu
      .find(filter)
      .sort(sorts.get(sort) ?? defaultSort)
      .toArray(),
    menu.distinct("location", publishedMenu),
  ])
  const vendors = await users
    .find({
      _id: { $in: docs.flatMap((item) => item.vendorId ?? []) },
      role: "vendor",
    })
    .toArray()
  const vendorsById = new Map(
    vendors.map((vendor) => [String(vendor._id), vendor])
  )

  const items = docs.map((item) =>
    publicItem(item, vendorsById.get(String(item.vendorId)))
  )
  if (!sorts.has(sort)) {
    items.sort((a, b) => Number(b.featured) - Number(a.featured))
  }

  res.json({
    items,
    locations: locations.filter(Boolean).sort(),
  })
})

/** One item, with all its photos and ingredients. */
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
    ...publicItem(item, vendor),
    images: item.images ?? [],
    ingredients: item.ingredients ?? [],
  })
})
