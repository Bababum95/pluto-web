import { describe, it, expect } from 'vitest'

import { calculateBaseRate } from '@/shared/lib/money'
import type { RateDto } from '@/entities/exchange-rate'

const ts = '2021-01-01T10:00:00.000Z'
const rates: RateDto[] = [
  { id: 'rate-usd', code: 'USD', value: 1, createdAt: ts, updatedAt: ts },
  { id: 'rate-eur', code: 'EUR', value: 0.92, createdAt: ts, updatedAt: ts },
  { id: 'rate-gbp', code: 'GBP', value: 0.79, createdAt: ts, updatedAt: ts },
]

describe('calculateBaseRate', () => {
  it('returns 1 when from and to are the same', () => {
    expect(calculateBaseRate(rates, 'USD', 'USD')?.toString()).toBe('1')
    expect(calculateBaseRate(rates, 'EUR', 'EUR')?.toString()).toBe('1')
  })

  it('computes rate as toValue/fromValue for different currencies', () => {
    expect(calculateBaseRate(rates, 'USD', 'EUR')?.toString()).toBe('0.92')
    expect(calculateBaseRate(rates, 'EUR', 'USD')?.toNumber()).toBeCloseTo(
      1 / 0.92
    )
    expect(calculateBaseRate(rates, 'USD', 'GBP')?.toString()).toBe('0.79')
    expect(calculateBaseRate(rates, 'GBP', 'EUR')?.toNumber()).toBeCloseTo(
      0.92 / 0.79
    )
  })

  it('can convert to and from USD when the feed omits USD', () => {
    const nonUsdRates = rates.filter(({ code }) => code !== 'USD')

    expect(calculateBaseRate(nonUsdRates, 'USD', 'EUR')?.toString()).toBe(
      '0.92'
    )
    expect(
      calculateBaseRate(nonUsdRates, 'EUR', 'USD')?.toNumber()
    ).toBeCloseTo(1 / 0.92)
  })

  it.each([0, -1, Infinity, NaN])('rejects a feed rate of %s', (value) => {
    const invalidRates = [{ ...rates[1], value }]

    expect(calculateBaseRate(invalidRates, 'EUR', 'USD')).toBeNull()
    expect(calculateBaseRate(invalidRates, 'USD', 'EUR')).toBeNull()
  })

  it('returns null when from currency not in rates', () => {
    expect(calculateBaseRate(rates, 'XXX', 'EUR')).toBeNull()
    expect(calculateBaseRate(rates, 'XXX', 'USD')).toBeNull()
  })

  it('returns null when to currency not in rates', () => {
    expect(calculateBaseRate(rates, 'USD', 'XXX')).toBeNull()
    expect(calculateBaseRate(rates, 'EUR', 'YYY')).toBeNull()
  })

  it('returns null when rates array is empty', () => {
    expect(calculateBaseRate([], 'USD', 'EUR')).toBeNull()
  })

  it('handles rate with decimal precision', () => {
    const result = calculateBaseRate(rates, 'EUR', 'USD')
    expect(result?.toFixed(20)).toBe('1.08695652173913043478')
  })
})
