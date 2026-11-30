import DecimalJs from 'decimal.js'

// Isolated configuration: importing another feature cannot change our arithmetic.
export const Decimal = DecimalJs.clone({ precision: 60, rounding: DecimalJs.ROUND_HALF_UP })
export type Decimal = DecimalJs
export type DecimalValue = DecimalJs.Value

export function decimal(value: DecimalValue): Decimal {
  const result = new Decimal(value)
  if (!result.isFinite()) throw new RangeError('Expected a finite decimal')
  return result
}

/** Canonical input only. Intermediate input such as "." is not a number. */
export function parseInputDecimal(value: string): Decimal | null {
  if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return null
  return decimal(value)
}

/** Keep intermediate editing states, a leading sign and one decimal separator. */
export function sanitizeDecimal(value: string): string {
  const cleaned = value.replace(/,/g, '.').replace(/[^0-9.]/g, '')
  const trimmed = value.trim()
  const sign = trimmed.startsWith('-') && (cleaned || trimmed === '-') ? '-' : ''
  const [integer, ...fraction] = cleaned.split('.')
  return sign + integer + (fraction.length ? '.' + fraction.join('') : '')
}

export function toSafeInteger(value: DecimalValue): number {
  const result = decimal(value)
  const number = result.toNumber()
  if (!result.isInteger() || !Number.isSafeInteger(number)) {
    throw new RangeError('Amount exceeds the safe integer range')
  }
  return Object.is(number, -0) ? 0 : number
}

export function toFiniteNumber(value: DecimalValue): number {
  const number = decimal(value).toNumber()
  if (!Number.isFinite(number)) throw new RangeError('Number exceeds the finite range')
  return Object.is(number, -0) ? 0 : number
}

export function formatThousands(value: string): string {
  const [integer, fraction] = value.split('.')
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return fraction === undefined ? grouped : `${grouped}.${fraction}`
}

/** Format from a decimal string, without first losing precision through Number. */
export function formatNumber(
  value: DecimalValue,
  { locale = 'ru-RU', minimumFractionDigits = 0, maximumFractionDigits = 18 }:
    { locale?: string; minimumFractionDigits?: number; maximumFractionDigits?: number } = {}
): string {
  const rounded = decimal(value).toDecimalPlaces(maximumFractionDigits)
  const fixed = (rounded.isZero() ? new Decimal(0) : rounded).toFixed(
    Math.max(minimumFractionDigits, rounded.decimalPlaces())
  )
  const [integer, fraction] = fixed.split('.')
  const integerText = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(BigInt(integer))
  const separator = new Intl.NumberFormat(locale).formatToParts(1.1).find(p => p.type === 'decimal')?.value ?? '.'
  const signed = integer === '-0' ? '-' + integerText.replace(/^-/, '') : integerText
  return fraction === undefined ? signed : `${signed}${separator}${fraction}`
}
