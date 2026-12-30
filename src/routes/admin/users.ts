import { Router } from "express"
import type { Filter } from "mongodb"

import { menu, users, type Role, type UserDoc } from "../../config/db.js"
import { isPremium } from "../../lib/plans.js"
import { contains, paginate, parseId, text } from "../../lib/query.js"

export const adminUsersRouter = Router()

const roles: Role[] = ["customer", "vendor", "admin"]

function toUser(user: UserDoc) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified ?? false,
    role: user.role ?? null,
    isBlocked: user.isBlocked ?? false,
    businessName: user.businessName ?? null,
    plan: user.role === "vendor" ? (isPremium(user) ? "premium" : "free") : null,
    createdAt: user.createdAt,
  }
}

adminUsersRouter.get("/", async (req, res) => {
  const filter: Filter<UserDoc> = {}
  const search = text(req.query.search)
  if (search) {
    filter.$or = [{ name: contains(search) }, { email: contains(search) }, { businessName: contains(search) }]
  }
  const role = roles.find((item) => item === req.query.role)
  if (role) filter.role = role

  const total = await users.countDocuments(filter)
  const { page, pages, skip, limit } = paginate(req.query.page, total)
  const items = await users
    .find(filter)
    .sort({ createdAt: -1, _id: 1 })
    .skip(skip)
    .limit(limit)
    .toArray()

  res.json({ items: items.map(toUser), total, page, pages })
})

adminUsersRouter.get("/:id", async (req, res) => {
  const _id = parseId(req.params.id, res)
  if (!_id) return

  const [user, menuItems] = await Promise.all([
    users.findOne({ _id }),
    menu.countDocuments({ vendorId: _id }),
  ])
  if (!user) {
    res.status(404).json({ message: "User not found" })
    return
  }
  res.json({ ...toUser(user), menuItems })
})

/** Block or unblock: `{ "isBlocked": true }`. */
adminUsersRouter.patch("/:id", async (req, res) => {
  const _id = parseId(req.params.id, res)
  if (!_id) return

  const isBlocked: unknown = req.body?.isBlocked
  if (typeof isBlocked !== "boolean") {
    res.status(400).json({ message: "isBlocked must be true or false" })
    return
  }

  const user = await users.findOne({ _id })
  if (!user) {
    res.status(404).json({ message: "User not found" })
    return
  }
  // Also stops admins from locking themselves out.
  if (user.role === "admin") {
    res.status(403).json({ message: "Admin accounts can't be blocked" })
    return
  }

  await users.updateOne({ _id }, { $set: { isBlocked } })
  res.json({ message: `${user.name} was ${isBlocked ? "blocked" : "unblocked"}` })
})
