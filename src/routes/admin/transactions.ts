import { Router } from "express"
import type { Filter } from "mongodb"

import {
  transactions,
  users,
  type TransactionDoc,
  type TransactionStatus,
} from "../../config/db.js"
import { displayName } from "../../lib/people.js"
import { paginate } from "../../lib/query.js"

export const adminTransactionsRouter = Router()

const statuses: TransactionStatus[] = ["pending", "paid", "failed"]

// Read-only on purpose: payment records come from the payment provider, so
// don't add a route here that edits or deletes them.
adminTransactionsRouter.get("/", async (req, res) => {
  const filter: Filter<TransactionDoc> = {}
  const status = statuses.find((item) => item === req.query.status)
  if (status) filter.status = status

  const total = await transactions.countDocuments(filter)
  const { page, pages, skip, limit } = paginate(req.query.page, total)
  const items = await transactions
    .find(filter)
    .sort({ createdAt: -1, _id: 1 })
    .skip(skip)
    .limit(limit)
    .toArray()

  const vendors = await users
    .find({ _id: { $in: items.map((item) => item.vendorId) } })
    .toArray()
  const vendorsById = new Map(
    vendors.map((vendor) => [String(vendor._id), vendor])
  )

  res.json({
    items: items.map((item) => {
      const vendor = vendorsById.get(String(item.vendorId))
      return {
        id: item._id,
        vendor: vendor ? { name: displayName(vendor), email: vendor.email } : null,
        plan: item.plan,
        amount: item.amount,
        currency: item.currency,
        status: item.status,
        createdAt: item.createdAt,
      }
    }),
    total,
    page,
    pages,
  })
})
