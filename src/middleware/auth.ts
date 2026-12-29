import type { NextFunction, Request, Response } from "express"
import { createRemoteJWKSet, errors, jwtVerify } from "jose"
import { ObjectId } from "mongodb"

import { users, type Role, type UserDoc } from "../config/db.js"
import { env } from "../config/env.js"

declare global {
  namespace Express {
    interface Request {
      user?: UserDoc
    }
  }
}

// Better Auth's JWT plugin publishes its public keys at this address.
const jwks = createRemoteJWKSet(new URL("/api/auth/jwks", env.clientUrl))

/** Requires a valid `Authorization: Bearer <token>` header. */
export async function verifyToken(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const [scheme, token] = req.headers.authorization?.split(" ") ?? []
  if (scheme !== "Bearer" || !token) {
    res.status(401).json({ message: "Please sign in to continue" })
    return
  }

  let userId: string | undefined
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: env.clientUrl,
      audience: env.clientUrl,
    })
    userId = payload.sub
  } catch (error) {
    // Couldn't load the keys: that's our problem, not a bad token.
    if (
      !(error instanceof errors.JOSEError) ||
      error instanceof errors.JWKSTimeout ||
      error.code === "ERR_JOSE_GENERIC"
    ) {
      throw error
    }
    res.status(401).json({ message: "Invalid or expired token" })
    return
  }

  // Role and blocked status come from the database, never from the client.
  const user =
    userId && ObjectId.isValid(userId)
      ? await users.findOne({ _id: new ObjectId(userId) })
      : null

  if (!user) {
    res.status(401).json({ message: "Account not found" })
    return
  }
  if (user.isBlocked) {
    res.status(403).json({ message: "Your account has been blocked" })
    return
  }

  req.user = user
  next()
}

/** Use after `verifyToken`, e.g. `requireRole("vendor")`. */
export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user?.role || !roles.includes(req.user.role)) {
      res.status(403).json({ message: "You don't have access to this" })
      return
    }
    next()
  }
}
