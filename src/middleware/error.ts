import type { NextFunction, Request, Response } from "express"

export function notFound(_req: Request, res: Response) {
  res.status(404).json({ message: "Route not found" })
}

// Express only treats this as an error handler if it takes four arguments.
export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  // Errors from Express itself (such as invalid JSON) carry a 4xx status.
  const status = (error as { status?: number } | null)?.status
  if (status && status >= 400 && status < 500) {
    res.status(status).json({
      message: status === 413 ? "That file is too large" : "Invalid request",
    })
    return
  }

  console.error(error)
  res.status(500).json({ message: "Something went wrong" })
}
