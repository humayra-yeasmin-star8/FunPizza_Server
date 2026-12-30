import { Router } from "express"
import { MongoServerError, ObjectId, type Filter } from "mongodb"

import {
  activeOrderStatuses,
  menu,
  orders,
  orderStatuses,
  publishedMenu,
  users,
  type MenuDoc,
  type OrderDoc,
  type UserDoc,
} from "../config/db.js"
import { deliveryDateError } from "../lib/delivery-date.js"
import { ordersByDay } from "../lib/order-stats.js"
import { displayName } from "../lib/people.js"
import { paginate, parseId } from "../lib/query.js"
import { requireRole, verifyToken } from "../middleware/auth.js"

export const ordersRouter = Router()

ordersRouter.use(verifyToken)

const MAX_ADDRESS = 300
const MAX_MESSAGE = 500

const duplicateMessage =
  "You already have an active order for this item on that date"

/** The parts of an order both people may see. */
function toOrder(order: OrderDoc) {
  return {
    id: order._id,
    itemId: order.itemId,
    itemName: order.itemName,
    price: order.price,
    deliveryDate: order.deliveryDate,
    deliveryAddress: order.deliveryAddress,
    message: order.message,
    status: order.status,
    createdAt: order.createdAt,
  }
}

/** The photo and category come from the menu item, which may be gone. */
function toPhoto(item: MenuDoc | null | undefined) {
  return {
    image: item?.images?.[0] ?? null,
    category: item?.category ?? "classic",
  }
}

function toPerson(person: UserDoc | null | undefined) {
  return person ? { name: displayName(person), email: person.email } : null
}

/** One page of orders, newest first, with the other person's details. */
async function listOrders(
  query: Record<string, unknown>,
  owner: Filter<OrderDoc>,
  otherPerson: "vendorId" | "customerId"
) {
  const filter: Filter<OrderDoc> = { ...owner }
  const status = orderStatuses.find((item) => item === query.status)
  if (status) filter.status = status

  const total = await orders.countDocuments(filter)
  const { page, pages, skip, limit } = paginate(query.page, total)
  const items = await orders
    .find(filter)
    .sort({ createdAt: -1, _id: 1 })
    .skip(skip)
    .limit(limit)
    .toArray()

  const [people, menuItems] = await Promise.all([
    users
      .find({ _id: { $in: items.map((item) => item[otherPerson]) } })
      .toArray(),
    menu.find({ _id: { $in: items.map((item) => item.itemId) } }).toArray(),
  ])
  const peopleById = new Map<string, UserDoc>(
    people.map((person) => [String(person._id), person])
  )
  const menuById = new Map<string, MenuDoc>(
    menuItems.map((item) => [String(item._id), item])
  )

  return {
    items: items.map((item) => ({
      order: {
        ...toOrder(item),
        ...toPhoto(menuById.get(String(item.itemId))),
      },
      person: toPerson(peopleById.get(String(item[otherPerson]))),
    })),
    total,
    page,
    pages,
  }
}

/** Orders the signed-in user placed. */
ordersRouter.get("/", async (req, res) => {
  const { items, ...rest } = await listOrders(
    req.query,
    { customerId: req.user!._id },
    "vendorId"
  )
  res.json({
    items: items.map(({ order, person }) => ({
      ...order,
      vendor: person,
    })),
    ...rest,
  })
})

/** How many orders the signed-in user placed, for their dashboard. */
ordersRouter.get("/overview", async (req, res) => {
  const customerId = req.user!._id
  const [total, pending, accepted, rejected, cancelled, byDay] =
    await Promise.all([
    orders.countDocuments({ customerId }),
    orders.countDocuments({ customerId, status: "pending" }),
    orders.countDocuments({ customerId, status: "accepted" }),
    orders.countDocuments({ customerId, status: "rejected" }),
    orders.countDocuments({ customerId, status: "cancelled" }),
    ordersByDay({ customerId }),
  ])
  res.json({
    total,
    pending,
    accepted,
    rejected,
    cancelled,
    ordersByDay: byDay,
  })
})

/** Orders customers placed with the signed-in vendor. */
ordersRouter.get("/received", requireRole("vendor"), async (req, res) => {
  const { items, ...rest } = await listOrders(
    req.query,
    { vendorId: req.user!._id },
    "customerId"
  )
  res.json({
    items: items.map(({ order, person }) => ({
      ...order,
      customer: person,
    })),
    ...rest,
  })
})

/** One order the signed-in user placed. */
ordersRouter.get("/:id", async (req, res) => {
  const _id = parseId(req.params.id, res)
  if (!_id) return

  const order = await orders.findOne({ _id, customerId: req.user!._id })
  if (!order) {
    res.status(404).json({ message: "Order not found" })
    return
  }
  const [item, vendor] = await Promise.all([
    menu.findOne({ _id: order.itemId }),
    users.findOne({ _id: order.vendorId }),
  ])
  res.json({ ...toOrder(order), ...toPhoto(item), vendor: toPerson(vendor) })
})

/**
 * Place an order. The customer comes from the token, and the vendor, name and
 * price from the menu item, so none of them can be faked in the request.
 */
ordersRouter.post("/", async (req, res) => {
  const customer = req.user!
  if (customer.role === "admin") {
    res.status(403).json({ message: "Admin accounts can't place orders" })
    return
  }

  const body = (req.body ?? {}) as Record<string, unknown>
  const deliveryAddress =
    typeof body.deliveryAddress === "string" ? body.deliveryAddress.trim() : ""
  const message = typeof body.message === "string" ? body.message.trim() : ""

  const problem =
    deliveryDateError(body.deliveryDate) ??
    (!deliveryAddress
      ? "Enter a delivery address"
      : deliveryAddress.length > MAX_ADDRESS
        ? `Keep the delivery address under ${MAX_ADDRESS} characters`
        : message.length > MAX_MESSAGE
          ? `Keep your message under ${MAX_MESSAGE} characters`
          : null)
  if (problem) {
    res.status(400).json({ message: problem })
    return
  }
  const deliveryDate = body.deliveryDate as string

  const { itemId } = body
  const item =
    typeof itemId === "string" && ObjectId.isValid(itemId)
      ? await menu.findOne({ _id: new ObjectId(itemId), ...publishedMenu })
      : null
  if (!item) {
    res.status(404).json({ message: "This item is no longer on the menu" })
    return
  }
  if (item.vendorId?.equals(customer._id)) {
    res.status(403).json({ message: "You can't order your own item" })
    return
  }

  const vendor = item.vendorId
    ? await users.findOne({ _id: item.vendorId, role: "vendor" })
    : null
  if (!vendor || vendor.isBlocked) {
    res.status(409).json({ message: "This item can't be ordered right now" })
    return
  }

  const duplicate = await orders.findOne({
    customerId: customer._id,
    itemId: item._id,
    deliveryDate,
    status: { $in: [...activeOrderStatuses] },
  })
  if (duplicate) {
    res.status(409).json({ message: duplicateMessage })
    return
  }

  const now = new Date()
  const order: OrderDoc = {
    _id: new ObjectId(),
    customerId: customer._id,
    vendorId: vendor._id,
    itemId: item._id,
    itemName: item.itemName,
    price: item.price,
    deliveryDate,
    deliveryAddress,
    message,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  }
  try {
    await orders.insertOne(order)
  } catch (error) {
    // Two requests at the same moment: the database's unique index stops one.
    if (error instanceof MongoServerError && error.code === 11000) {
      res.status(409).json({ message: duplicateMessage })
      return
    }
    throw error
  }

  res.status(201).json({
    id: order._id,
    message: `Your order for ${item.itemName} was sent to ${displayName(vendor)}`,
  })
})

/**
 * Answer a pending order. Its vendor can send `{ "status": "accepted" }` or
 * `"rejected"`, and its customer can send `"cancelled"`.
 */
ordersRouter.patch("/:id", async (req, res) => {
  const _id = parseId(req.params.id, res)
  if (!_id) return

  const user = req.user!
  const order = await orders.findOne({ _id })
  const isVendor = order?.vendorId.equals(user._id) && user.role === "vendor"
  const isCustomer = order?.customerId.equals(user._id)
  // The same answer for other people's orders, so IDs can't be guessed.
  if (!order || (!isVendor && !isCustomer)) {
    res.status(404).json({ message: "Order not found" })
    return
  }

  const { status } = (req.body ?? {}) as Record<string, unknown>
  const allowed = isVendor
    ? status === "accepted" || status === "rejected"
    : status === "cancelled"
  if (!allowed) {
    res.status(400).json({ message: "You can't give this order that status" })
    return
  }

  // Checking the status in the same step means only one answer can win.
  const { matchedCount } = await orders.updateOne(
    { _id, status: "pending" },
    { $set: { status: status as OrderDoc["status"], updatedAt: new Date() } }
  )
  if (matchedCount === 0) {
    res.status(409).json({ message: "Only pending orders can be changed" })
    return
  }
  res.json({ message: `Order for ${order.itemName} ${status}` })
})
