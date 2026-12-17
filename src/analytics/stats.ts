/** Basic descriptive statistics. Pure functions, no I/O. Empty input → null (never 0). */

export function mean(xs: number[]): number | null {
  if (xs.length === 0) return null
  return xs.reduce((a, b) => a + b, 0) / xs.length
}

export function median(xs: number[]): number | null {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Sample standard deviation (Bessel-corrected, n − 1). Needs n ≥ 2. */
export function sampleStdDev(xs: number[]): number | null {
  if (xs.length < 2) return null
  const m = mean(xs) as number
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1))
}

export function range(xs: number[]): number | null {
  if (xs.length === 0) return null
  return Math.max(...xs) - Math.min(...xs)
}

/** Coefficient of variation in percent: sample SD / mean × 100. */
export function coefficientOfVariation(xs: number[]): number | null {
  const sd = sampleStdDev(xs)
  const m = mean(xs)
  if (sd === null || m === null || m === 0) return null
  return (sd / m) * 100
}

/** Ordinary least squares y = a + b·x with R². Needs ≥ 3 points with variance in x. */
export function linearRegression(points: { x: number; y: number }[]): { intercept: number; slope: number; r2: number; n: number } | null {
  const n = points.length
  if (n < 3) return null
  const mx = points.reduce((a, p) => a + p.x, 0) / n
  const my = points.reduce((a, p) => a + p.y, 0) / n
  let sxx = 0
  let sxy = 0
  let syy = 0
  for (const p of points) {
    sxx += (p.x - mx) ** 2
    sxy += (p.x - mx) * (p.y - my)
    syy += (p.y - my) ** 2
  }
  if (sxx === 0) return null
  const slope = sxy / sxx
  const intercept = my - slope * mx
  const r2 = syy === 0 ? 1 : (sxy * sxy) / (sxx * syy)
  return { intercept, slope, r2, n }
}
