import { decimal, Decimal, type DecimalValue } from '@/shared/lib/numbers'
import { fromMinorUnits, moneyFromDecimal, type MoneyCurrency } from './amount'

type ExchangeRate = { code: string; value: DecimalValue }

/** Rate feeds contain units per USD; USD does not require a feed entry. */
export function calculateBaseRate(rates: readonly ExchangeRate[], from: string, to: string): Decimal | null {
  if (!from || !to) return null
  if (from === to) return new Decimal(1)
  const rateFor = (code: string): Decimal | null => {
    if (code === 'USD') return new Decimal(1)
    const found = rates.find(rate => rate.code === code)
    if (!found) return null
    try { const value = decimal(found.value); return value.gt(0) ? value : null } catch { return null }
  }
  const source = rateFor(from)
  const target = rateFor(to)
  return source && target ? target.div(source) : null
}

export function convertDecimalAmount(value: DecimalValue, from: string, to: string, rates: readonly ExchangeRate[]): Decimal | null {
  const rate = calculateBaseRate(rates, from, to)
  return rate ? decimal(value).mul(rate) : null
}

export function convertMoneyAmount<C extends MoneyCurrency>({ amountRaw, scale, sourceCurrency, targetCurrency, rates }: {
  amountRaw: number; scale: number; sourceCurrency: MoneyCurrency; targetCurrency: C; rates: readonly ExchangeRate[]
}) {
  const converted = convertDecimalAmount(fromMinorUnits({ raw: amountRaw, scale }), sourceCurrency.code, targetCurrency.code, rates)
  return converted === null ? null : moneyFromDecimal(converted, targetCurrency)
}
