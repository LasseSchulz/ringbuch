// Renders the RINGBUCH icon (ring + shot) as PNGs without external dependencies.
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

const BG = [0x09, 0x0c, 0x12], RING = [0x3b, 0x82, 0xf6], SHOT = [0xf8, 0xfa, 0xfc]

function crc32(buf) {
  let c, crc = 0xffffffff
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crc = (crc >>> 8) ^ c
  }
  return (crc ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

function render(size, { scale = 1, rounded = true }) {
  const ss = 4 // supersampling
  const raw = Buffer.alloc(size * (size * 4 + 1))
  const c = size / 2, R = size * 0.30 * scale, W = size * 0.075 * scale
  const sx = c + size * 0.125 * scale, sy = c - size * 0.125 * scale, sr = size * 0.11 * scale
  const corner = size * 0.22
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    for (let x = 0; x < size; x++) {
      let acc = [0, 0, 0, 0]
      for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
        const px = x + (i + 0.5) / ss, py = y + (j + 0.5) / ss
        let col = BG, a = 1
        if (rounded) {
          const dx = Math.max(corner - px, 0, px - (size - corner)), dy = Math.max(corner - py, 0, py - (size - corner))
          if (dx * dx + dy * dy > corner * corner) a = 0
        }
        const d = Math.hypot(px - c, py - c)
        if (Math.abs(d - R) < W / 2) col = RING
        if (Math.hypot(px - sx, py - sy) < sr) col = SHOT
        acc[0] += col[0] * a; acc[1] += col[1] * a; acc[2] += col[2] * a; acc[3] += 255 * a
      }
      const o = y * (size * 4 + 1) + 1 + x * 4, n = ss * ss
      const al = acc[3] / n
      raw[o] = al ? acc[0] / n / (al / 255) : 0; raw[o + 1] = al ? acc[1] / n / (al / 255) : 0; raw[o + 2] = al ? acc[2] / n / (al / 255) : 0; raw[o + 3] = al
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

writeFileSync('public/pwa-192.png', render(192, { rounded: true }))
writeFileSync('public/pwa-512.png', render(512, { rounded: true }))
writeFileSync('public/pwa-512-maskable.png', render(512, { scale: 0.8, rounded: false }))
writeFileSync('public/apple-touch-icon.png', render(180, { rounded: false }))
console.log('icons written')
