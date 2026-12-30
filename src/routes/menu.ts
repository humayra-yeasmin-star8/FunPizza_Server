import { Router } from "express"
import type { Filter, Sort } from "mongodb"

import { menu, type MenuCategory, type MenuDoc } from "../config/db.js"

export const menuRouter = Router()

const categories: MenuCategory[] = ["pizzas", "drinks", "sides"]

// Ending on _id keeps the order the same when two items tie.
const sorts = new Map<unknown, Sort>([
  ["price-asc", { price: 1, _id: 1 }],
  ["price-desc", { price: -1, _id: 1 }],
])
const defaultSort: Sort = { bestSeller: -1, name: 1, _id: 1 }

/** The public menu. Unknown filter values are ignored. */
menuRouter.get("/", async (req, res) => {
  const { category, location, sort } = req.query

  const filter: Filter<MenuDoc> = {}
  if (category === "best-sellers") {
    filter.bestSeller = true
  } else {
    const match = categories.find((item) => item === category)
    if (match) filter.category = match
  }
  // Only plain text, so a query can't smuggle in a MongoDB operator.
  if (typeof location === "string" && location) filter.location = location

  const [items, locations] = await Promise.all([
    menu
      .find(filter)
      .sort(sorts.get(sort) ?? defaultSort)
      .toArray(),
    menu.distinct("location"),
  ])

  res.json({
    items: items.map((item) => ({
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
    })),
    locations: locations.filter(Boolean).sort(),
  })
})
