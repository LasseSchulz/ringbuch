/** Pixel operations for the photo of a screen. Pure functions on 8-bit gray images. */
export interface Gray {
  data: Uint8ClampedArray
  w: number
  h: number
}

export function toGray(rgba: Uint8ClampedArray, w: number, h: number): Gray {
  const data = new Uint8ClampedArray(w * h)
  for (let i = 0, p = 0; i < data.length; i++, p += 4) data[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]
  return { data, w, h }
}

/** Maps a point of the cut-out back to the source image. */
export interface View {
  x: number
  y: number
  w: number
  h: number
  /** Target pixels per source pixel. */
  scale: number
  /** dy/dx of the text lines in the source; the cut-out is sheared so that lines become horizontal. */
  slope: number
}

export const viewToSource = (v: View, px: number, py: number) => {
  const x = v.x + px / v.scale
  return { x, y: v.y + py / v.scale + v.slope * (x - v.x) }
}

/** Cuts out, scales (bilinear) and straightens. Outside of the source counts as white. */
export function cut(src: Gray, v: View): Gray {
  const w = Math.max(1, Math.round(v.w * v.scale))
  const h = Math.max(1, Math.round(v.h * v.scale))
  const data = new Uint8ClampedArray(w * h)
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const s = viewToSource(v, i, j)
      const x0 = Math.floor(s.x)
      const y0 = Math.floor(s.y)
      if (x0 < 0 || y0 < 0 || x0 + 1 >= src.w || y0 + 1 >= src.h) {
        data[j * w + i] = 255
        continue
      }
      const fx = s.x - x0
      const fy = s.y - y0
      const k = y0 * src.w + x0
      data[j * w + i] = (src.data[k] * (1 - fx) + src.data[k + 1] * fx) * (1 - fy) + (src.data[k + src.w] * (1 - fx) + src.data[k + src.w + 1] * fx) * fy
    }
  }
  return { data, w, h }
}

/** Evens out shadows and reflections: every pixel relative to the brightness around it. */
export function flatten(src: Gray, radius: number): Gray {
  const { w, h } = src
  const sum = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) {
    let row = 0
    for (let x = 0; x < w; x++) {
      row += src.data[y * w + x]
      sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row
    }
  }
  const data = new Uint8ClampedArray(w * h)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius)
    const y1 = Math.min(h, y + radius + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius)
      const x1 = Math.min(w, x + radius + 1)
      const mean = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0))
      // text is at most 5–60 % darker than its background
      const rel = src.data[y * w + x] / Math.max(mean, 1)
      data[y * w + x] = Math.max(0, Math.min(255, (rel - 0.45) * (255 / 0.5)))
    }
  }
  return { data, w, h }
}
