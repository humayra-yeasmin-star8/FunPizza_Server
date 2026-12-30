import "dotenv/config"

function required(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(`Missing environment variable: ${name}`)
  }
  return value
}

export const env = {
  port: Number(process.env.PORT ?? 5000),
  mongodbUri: required("MONGODB_URI"),
  dbName: process.env.DB_NAME ?? "pizzahubdb",
  // No trailing slash, so it matches the browser's Origin header exactly.
  clientUrl: required("CLIENT_URL").replace(/\/+$/, ""),
  stripeSecretKey: required("STRIPE_SECRET_KEY"),
  stripePriceId: required("STRIPE_PRICE_ID"),
  stripeWebhookSecret: required("STRIPE_WEBHOOK_SECRET"),
  // Only photo uploads need this, so the rest works without it.
  imgbbApiKey: process.env.IMGBB_API_KEY ?? "",
}
