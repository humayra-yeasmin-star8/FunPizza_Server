import type { Filter } from "mongodb"

import { orders, type OrderDoc } from "../config/db.js"

const DAYS = 14
const DAY = 24 * 60 * 60 * 1000
const TIME_ZONE = "Asia/Dhaka"

/** How many orders were placed on each of the last 14 days, oldest first. */
export async function ordersByDay(filter: Filter<OrderDoc> = {}) {
  const now = Date.now()
  // Swedish dates are written as YYYY-MM-DD, like MongoDB's below.
  const dates = Array.from({ length: DAYS }, (_, index) =>
    new Date(now - (DAYS - 1 - index) * DAY).toLocaleDateString("sv-SE", {
      timeZone: TIME_ZONE,
    })
  )

  const rows = await orders
    .aggregate<{ _id: string; count: number }>([
      { $match: { ...filter, createdAt: { $gte: new Date(now - DAYS * DAY) } } },
      {
        $group: {
          _id: {
            $dateToString: {
              date: "$createdAt",
              format: "%Y-%m-%d",
              timezone: TIME_ZONE,
            },
          },
          count: { $sum: 1 },
        },
      },
    ])
    .toArray()

  const counts = new Map(rows.map((row) => [row._id, row.count]))
  return dates.map((date) => ({ date, count: counts.get(date) ?? 0 }))
}
