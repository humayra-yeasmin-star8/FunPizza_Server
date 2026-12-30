import { Router, raw } from "express"

import { menu, menuStatuses, orders } from "../../config/db.js"
import { env } from "../../config/env.js"
import { isPhoto, uploadPhoto } from "../../lib/imgbb.js"
import { ordersByDay } from "../../lib/order-stats.js"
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
    byDay,
    byStatus,
  ] = await Promise.all([
    menu.countDocuments({ vendorId }),
    countActiveItems(vendorId),
    orders.countDocuments({ vendorId, status: "pending" }),
    orders.countDocuments({ vendorId, status: "accepted" }),
    ordersByDay({ vendorId }),
    Promise.all(
      menuStatuses.map(async (status) => ({
        status,
        count: await menu.countDocuments({ vendorId, status }),
      }))
    ),
  ])

  res.json({
    menuItems,
    activeMenuItems,
    pendingOrders,
    acceptedOrders,
    isPremium: isPremium(req.user),
    freeActiveItems: FREE_ACTIVE_ITEMS,
    ordersByDay: byDay,
    menuByStatus: byStatus,
  })
})

/** Send a photo file as the body. Answers with its address on ImgBB. */
vendorRouter.post(
  "/photos",
  raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: "4mb" }),
  async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !isPhoto(req.body)) {
      res.status(400).json({ message: "Choose a JPG, PNG or WebP photo" })
      return
    }
    if (!env.imgbbApiKey) {
      console.error("Set IMGBB_API_KEY in .env to allow photo uploads")
      res.status(503).json({
        message: "Photo uploads aren't set up yet. Add a photo link instead.",
      })
      return
    }

    const url = await uploadPhoto(req.body)
    if (!url) {
      res
        .status(502)
        .json({ message: "The photo couldn't be uploaded. Please try again." })
      return
    }
    res.status(201).json({ url })
  }
)

vendorRouter.use("/menu", vendorMenuRouter)
