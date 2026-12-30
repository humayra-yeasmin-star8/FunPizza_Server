import cors from "cors"
import express from "express"

import { env } from "./config/env.js"
import { errorHandler, notFound } from "./middleware/error.js"
import { adminRouter } from "./routes/admin/index.js"
import { meRouter } from "./routes/me.js"
import { menuRouter } from "./routes/menu.js"
import { ordersRouter } from "./routes/orders.js"
import { stripeWebhookRouter } from "./routes/stripe-webhook.js"
import { subscriptionRouter } from "./routes/subscription.js"
import { vendorRouter } from "./routes/vendor/index.js"

export const app = express()

app.use(cors({ origin: env.clientUrl }))
// Before express.json(), because it needs the request exactly as sent.
app.use("/api/stripe/webhook", stripeWebhookRouter)
app.use(express.json())

app.get("/", (_req, res) => {
  res.json({ message: "PizzaHub server is running" })
})

app.use("/api/me", meRouter)
app.use("/api/menu", menuRouter)
app.use("/api/orders", ordersRouter)
app.use("/api/subscription", subscriptionRouter)
app.use("/api/vendor", vendorRouter)
app.use("/api/admin", adminRouter)

app.use(notFound)
app.use(errorHandler)
