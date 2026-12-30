import type { UserDoc } from "../config/db.js"

/** The name others see: a vendor's restaurant if it has one, or their own. */
export function displayName(user: UserDoc): string {
  return (user.role === "vendor" && user.businessName) || user.name
}
