/** PizzaHub delivers in Dhaka, so "today" means today there. */
const TIME_ZONE = "Asia/Dhaka"
const MAX_DAYS_AHEAD = 30

function dateAfter(days: number): string {
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000)
  // Swedish dates are written as YYYY-MM-DD.
  return date.toLocaleDateString("sv-SE", { timeZone: TIME_ZONE })
}

/** What's wrong with a delivery date (YYYY-MM-DD), or null if it's fine. */
export function deliveryDateError(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return "Choose a delivery date"
  }
  // Catches dates that don't exist, such as 30 February.
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.getTime()) || !date.toISOString().startsWith(value)) {
    return "Choose a real delivery date"
  }
  if (value < dateAfter(0)) return "The delivery date can't be in the past"
  if (value > dateAfter(MAX_DAYS_AHEAD)) {
    return `Choose a delivery date within ${MAX_DAYS_AHEAD} days`
  }
  return null
}
