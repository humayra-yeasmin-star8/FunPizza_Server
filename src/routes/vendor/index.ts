import { Router } from "express"

import { menu, orders, subscriptions } from "../../config/db.js"
import {
  countActiveItems,
  FREE_ACTIVE_ITEMS,
  isPremium,
} from "../../lib/plans.js"
import { requireRole, verifyToken } from "../../middleware/auth.js"
import { vendorMenuRouter } from "./menu.js"

export const vendorRouter = Router()

// Everything below is for vendors only, and only about their own things.
vendorRouter.use(verifyToken, requireRole("vendor"))

/** The totals on the dashboard's overview. */
vendorRouter.get("/overview", async (req, res) => {
  const vendorId = req.user!._id
  const [
    menuItems,
    activeMenuItems,
    pendingOrders,
    acceptedOrders,
    subscription,
  ] = await Promise.all([
    menu.countDocuments({ vendorId }),
    countActiveItems(vendorId),
    orders.countDocuments({ vendorId, status: "pending" }),
    orders.countDocuments({ vendorId, status: "accepted" }),
    subscriptions.findOne({ _id: vendorId }),
  ])

  res.json({
    menuItems,
    activeMenuItems,
    pendingOrders,
    acceptedOrders,
    isPremium: isPremium(subscription),
    freeActiveItems: FREE_ACTIVE_ITEMS,
  })
})

vendorRouter.use("/menu", vendorMenuRouter)
