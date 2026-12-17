import { describe, expect, it } from 'vitest'
import { fmtDeltaCm, fmtKg, fmtM, parseDistance, parseKg } from '@/utils/units'
import { escapeCsvCell, toCsv } from '@/utils/csv'
import { isoWeek, toLocalDate } from '@/utils/dates'
import { sanitizeUrl } from '@/utils/url'

describe('distance input', () => {
  it.each([
    ['18,42', 1842], ['18.42', 1842], ['18,4', 1840], ['18', 1800], [' 18,42 m ', 1842], ['9,05', 905],
  ])('%s → %d cm', (input, cm) => expect(parseDistance(input)).toEqual({ ok: true, cm }))
  it.each(['', 'abc', '18,423', '1.842,00', '0,3', '35', '-5'])('rejects %s', (input) => expect(parseDistance(input).ok).toBe(false))
})

describe('formatting', () => {
  it('metres with decimal comma', () => expect(fmtM(1825)).toBe('18,25'))
  it('averages round to cm', () => expect(fmtM(1824.666)).toBe('18,25'))
  it('missing stays a dash', () => expect(fmtM(null)).toBe('–'))
  it('kg', () => {
    expect(fmtKg(7260)).toBe('7,26 kg')
    expect(fmtKg(8000)).toBe('8 kg')
    expect(parseKg('7,26')).toBe(7260)
    expect(parseKg('0,5')).toBeNull()
  })
  it('delta', () => {
    expect(fmtDeltaCm(24)).toBe('+24 cm')
    expect(fmtDeltaCm(-3.4)).toBe('−3 cm')
  })
})

describe('csv', () => {
  it('blocks formula injection', () => {
    expect(escapeCsvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(escapeCsvCell('@SUM(A1)')).toBe(`'@SUM(A1)`)
    expect(escapeCsvCell('+49 123')).toBe(`'+49 123`)
  })
  it('numbers use decimal comma and are not escaped', () => {
    expect(escapeCsvCell(18.42)).toBe('18,42')
    expect(escapeCsvCell(-3)).toBe('-3')
  })
  it('quotes separators', () => expect(escapeCsvCell('a;b')).toBe('"a;b"'))
  it('has BOM and CRLF', () => expect(toCsv(['a'], [[1]])).toBe('﻿a\r\n1\r\n'))
})

describe('dates', () => {
  it('training day in Berlin, not UTC', () => {
    expect(toLocalDate(new Date('2026-06-30T22:30:00Z'), 'Europe/Berlin')).toBe('2026-07-01')
  })
  it('ISO week', () => {
    expect(isoWeek('2026-01-01')).toEqual({ year: 2026, week: 1 })
    expect(isoWeek('2027-01-01')).toEqual({ year: 2026, week: 53 })
    expect(isoWeek('2026-12-17')).toEqual({ year: 2026, week: 51 })
  })
})

describe('urls', () => {
  it('only http(s)', () => {
    expect(sanitizeUrl('javascript:alert(1)')).toBeNull()
    expect(sanitizeUrl('https://youtu.be/abc')).toBe('https://youtu.be/abc')
    expect(sanitizeUrl('nonsense')).toBeNull()
  })
})
