import cors from "cors"
import express from "express"

import { env } from "./config/env.js"
import { errorHandler, notFound } from "./middleware/error.js"
import { adminRouter } from "./routes/admin/index.js"
import { meRouter } from "./routes/me.js"
import { menuRouter } from "./routes/menu.js"
import { ordersRouter } from "./routes/orders.js"

export const app = express()

app.use(cors({ origin: env.clientUrl }))
app.use(express.json())

app.get("/", (_req, res) => {
  res.json({ message: "PizzaHub server is running" })
})

app.use("/api/me", meRouter)
app.use("/api/menu", menuRouter)
app.use("/api/orders", ordersRouter)
app.use("/api/admin", adminRouter)

app.use(notFound)
app.use(errorHandler)
