/** Only http(s) links are accepted for videos; javascript:, data: etc. are rejected. */
export function sanitizeUrl(input: string | null | undefined): string | null {
  if (!input) return null
  const s = input.trim()
  if (s === '') return null
  try {
    const u = new URL(s)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null
  } catch {
    return null
  }
}
