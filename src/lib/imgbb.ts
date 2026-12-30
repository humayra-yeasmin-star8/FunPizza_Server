import { env } from "../config/env.js"

const UPLOAD_URL = "https://api.imgbb.com/1/upload"

/** Where ImgBB serves uploaded photos from. */
const photoHosts = ["i.ibb.co", "i.ibb.co.com"]

/** Photos must be uploaded here, so links to other sites are refused. */
export function isImgbbUrl(value: string): boolean {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  return url.protocol === "https:" && photoHosts.includes(url.hostname)
}

/** Checks the file's first bytes, because its type can be faked. */
export function isPhoto(file: Buffer): boolean {
  const start = file.toString("latin1", 0, 12)
  return (
    start.startsWith("\xff\xd8\xff") || // JPEG
    start.startsWith("\x89PNG\r\n") ||
    (start.startsWith("RIFF") && start.endsWith("WEBP"))
  )
}

/** Uploads a photo to ImgBB and returns its address, or null if it fails. */
export async function uploadPhoto(file: Buffer): Promise<string | null> {
  const form = new FormData()
  form.set("image", file.toString("base64"))

  try {
    const response = await fetch(`${UPLOAD_URL}?key=${env.imgbbApiKey}`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(30_000),
    })
    const result = (await response.json()) as {
      data?: { url?: string; display_url?: string }
      error?: { message?: string }
    }
    // The display version is smaller when the original is very large.
    const url = result.data?.display_url ?? result.data?.url
    if (response.ok && url && isImgbbUrl(url)) return url
    console.error("ImgBB refused a photo", response.status, result.error)
  } catch (error) {
    console.error("Couldn't reach ImgBB", error)
  }
  return null
}
