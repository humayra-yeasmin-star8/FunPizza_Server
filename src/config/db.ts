import { MongoClient, type ObjectId } from "mongodb"

import { env } from "./env.js"

export type Role = "vendor" | "customer" | "admin"

/** Users are created by Better Auth in the client app; the server reads them. */
export type UserDoc = {
  _id: ObjectId
  name: string
  email: string
  image?: string | null
  role?: Role
  isBlocked?: boolean
}

// The driver connects on the first query and then reuses the connection.
const client = new MongoClient(env.mongodbUri)
const db = client.db(env.dbName)

export const users = db.collection<UserDoc>("user")
