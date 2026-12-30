import { Router } from "express"

import { verifyToken } from "../middleware/auth.js"

export const meRouter = Router()

/** The signed-in user, as stored in the database. */
meRouter.get("/", verifyToken, (req, res) => {
  const { _id, name, email, image, role, businessName } = req.user!
  res.json({
    id: _id,
    name,
    email,
    image: image ?? null,
    role: role ?? null,
    businessName: businessName ?? null,
  })
})
