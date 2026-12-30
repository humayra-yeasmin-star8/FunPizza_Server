import { Router } from "express"

import { menu, transactions, users } from "../../config/db.js"
import { requireRole, verifyToken } from "../../middleware/auth.js"
import { adminMenuRouter } from "./menu.js"
import { adminTransactionsRouter } from "./transactions.js"
import { adminUsersRouter } from "./users.js"

export const adminRouter = Router()

// Everything below is for admins only.
adminRouter.use(verifyToken, requireRole("admin"))

/** The totals on the dashboard's overview. */
adminRouter.get("/overview", async (_req, res) => {
  const [
    totalUsers,
    vendors,
    customers,
    menuItems,
    pendingMenuItems,
    totalTransactions,
  ] = await Promise.all([
    users.countDocuments(),
    users.countDocuments({ role: "vendor" }),
    users.countDocuments({ role: "customer" }),
    menu.countDocuments(),
    menu.countDocuments({ status: "pending" }),
    transactions.countDocuments(),
  ])

  res.json({
    users: totalUsers,
    vendors,
    customers,
    menuItems,
    pendingMenuItems,
    transactions: totalTransactions,
  })
})

adminRouter.use("/users", adminUsersRouter)
adminRouter.use("/menu", adminMenuRouter)
adminRouter.use("/transactions", adminTransactionsRouter)
