import type { Response } from "express"
import { ObjectId } from "mongodb"

const PAGE_SIZE = 20

/**
 * Query values as plain text. Anything else (repeated or nested values)
 * becomes "", so a query can't smuggle in a MongoDB operator.
 */
export function text(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 100) : ""
}

/** A price from the URL, or undefined if it isn't a usable number. */
export function price(value: unknown): number | undefined {
  const number = text(value) ? Number(text(value)) : NaN
  return Number.isFinite(number) && number >= 0 ? number : undefined
}

/** Matches text anywhere, ignoring case, with special characters escaped. */
export function contains(search: string): RegExp {
  return new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
}

/** Works out which page was asked for, and what to skip to get there. */
export function paginate(pageQuery: unknown, total: number) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const asked = Number.parseInt(text(pageQuery), 10) || 1
  const page = Math.min(Math.max(asked, 1), pages)
  return { page, pages, skip: (page - 1) * PAGE_SIZE, limit: PAGE_SIZE }
}

/** Reads an ID from the URL, or answers 404 and returns null. */
export function parseId(id: unknown, res: Response): ObjectId | null {
  if (typeof id === "string" && ObjectId.isValid(id)) return new ObjectId(id)
  res.status(404).json({ message: "Not found" })
  return null
}
