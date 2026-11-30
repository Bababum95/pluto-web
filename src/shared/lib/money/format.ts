import { decimal, formatNumber, type DecimalValue } from '@/shared/lib/numbers'
import type { MoneyCurrency } from './amount'

export type FormatBalanceParams = { balance: DecimalValue; currency: MoneyCurrency; locale?: string }

export function formatBalance({ balance, currency, locale = 'ru-RU' }: FormatBalanceParams): string {
  const rounded = decimal(balance).toDecimalPlaces(currency.decimal_digits)
  const negative = !rounded.isZero() && rounded.isNegative()
  const number = formatNumber(rounded.abs(), {
    locale,
    minimumFractionDigits: currency.decimal_digits,
    maximumFractionDigits: currency.decimal_digits,
  })
  try {
    // Use Intl for currency placement/symbol only; the amount stays an exact decimal.
    let inserted = false
    return new Intl.NumberFormat(locale, { style: 'currency', currency: currency.code })
      .formatToParts(negative ? -1 : 1).map(part => {
        if (!['integer', 'group', 'decimal', 'fraction'].includes(part.type)) return part.value
        if (inserted) return ''
        inserted = true
        return number
      }).join('')
  } catch {
    return `${negative ? '-' : ''}${number} ${currency.code}`
  }
}
