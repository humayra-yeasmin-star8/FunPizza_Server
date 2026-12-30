import { app } from "./app.js"
import { createIndexes } from "./config/db.js"
import { env } from "./config/env.js"

app.listen(env.port, () => {
  console.log(`PizzaHub server running on http://localhost:${env.port}`)
})

createIndexes().catch((error) => {
  console.error("Couldn't create the database indexes", error)
})
