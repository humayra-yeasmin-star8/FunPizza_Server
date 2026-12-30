import { menuCategories, type MenuDoc } from "../config/db.js"

const MAX_NAME = 80
const MAX_DESCRIPTION = 500
const MAX_LOCATION = 60
const MAX_PRICE = 1000
const MAX_INGREDIENTS = 20
const MAX_URL = 2000

type MenuInput = Pick<
  MenuDoc,
  "name" | "category" | "description" | "price" | "location" | "ingredients"
> & { image?: string }

/** Plain text without extra spaces. Anything else becomes "". */
function clean(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : ""
}

/** Only https, because browsers block or warn about anything else. */
function isImageUrl(value: string): boolean {
  if (value.length > MAX_URL || !URL.canParse(value)) return false
  const url = new URL(value)
  return url.protocol === "https:" && !url.username && !url.password
}

/**
 * Checks a vendor's menu item. Returns what's wrong as text, or only the
 * fields a vendor may set, so a request can't approve or reassign an item.
 */
export function readMenuInput(body: unknown): string | MenuInput {
  const input = (body ?? {}) as Record<string, unknown>

  const name = clean(input.name)
  if (!name) return "Enter the item's name"
  if (name.length > MAX_NAME)
    return `Keep the name under ${MAX_NAME} characters`

  const category = menuCategories.find((item) => item === input.category)
  if (!category) return "Choose a category"

  const description = clean(input.description)
  if (!description) return "Enter a description"
  if (description.length > MAX_DESCRIPTION)
    return `Keep the description under ${MAX_DESCRIPTION} characters`

  if (typeof input.price !== "number" || !Number.isFinite(input.price))
    return "Enter a price"
  const price = Math.round(input.price * 100) / 100
  if (price <= 0 || price > MAX_PRICE)
    return `The price must be between $0.01 and $${MAX_PRICE}`

  const location = clean(input.location)
  if (!location) return "Enter a location"
  if (location.length > MAX_LOCATION)
    return `Keep the location under ${MAX_LOCATION} characters`

  const ingredients = Array.isArray(input.ingredients)
    ? input.ingredients.map(clean).filter(Boolean)
    : []
  if (
    ingredients.length > MAX_INGREDIENTS ||
    ingredients.some((item) => item.length > MAX_NAME)
  )
    return `List up to ${MAX_INGREDIENTS} short ingredients`

  const fields = { name, category, description, price, location, ingredients }
  if (input.image === undefined) return fields
  const image = typeof input.image === "string" ? input.image.trim() : ""
  if (!isImageUrl(image)) return "Enter an image URL that starts with https://"
  return { ...fields, image }
}
