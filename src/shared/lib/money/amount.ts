import { decimal, Decimal, parseInputDecimal, toFiniteNumber, toSafeInteger, type DecimalValue } from '@/shared/lib/numbers'

export type MinorAmount = { raw: number; scale: number }
export type MoneyCurrency = { code: string; decimal_digits: number }
export type Money<C extends MoneyCurrency = MoneyCurrency> = MinorAmount & { currency: C }
export const MAX_MONEY_SCALE = 18

export function assertMoneyScale(scale: number): void {
  if (!Number.isInteger(scale) || scale < 0 || scale > MAX_MONEY_SCALE) {
    throw new RangeError('Money scale must be an integer between 0 and 18')
  }
}

export function fromMinorUnits({ raw, scale }: MinorAmount): Decimal {
  assertMoneyScale(scale)
  return decimal(toSafeInteger(raw)).div(new Decimal(10).pow(scale))
}

/** The only rounding/serialization boundary for monetary amounts. */
export function toMinorUnits(value: DecimalValue, scale = decimal(value).decimalPlaces()): MinorAmount {
  assertMoneyScale(scale)
  const rounded = decimal(value).toDecimalPlaces(scale, Decimal.ROUND_HALF_UP)
  return { raw: toSafeInteger(rounded.mul(new Decimal(10).pow(scale))), scale }
}

export function moneyFromDecimal<C extends MoneyCurrency>(value: DecimalValue, currency: C, scale = currency.decimal_digits) {
  const amount = toMinorUnits(value, scale)
  return { ...amount, value: toFiniteNumber(fromMinorUnits(amount)), currency }
}

/** Add only amounts in the requested currency; align scales before addition. */
export function sumMoney<C extends MoneyCurrency>(amounts: readonly Money[], currency: C, scale = currency.decimal_digits) {
  let total = new Decimal(0)
  for (const amount of amounts) {
    if (amount.currency.code !== currency.code) throw new RangeError('Cannot add different currencies')
    total = total.add(fromMinorUnits(amount))
  }
  return moneyFromDecimal(total, currency, scale)
}

export function parseDecimal(value: string): { balance: number; scale: number } {
  // An empty initial account balance is explicitly zero; malformed input is never zero.
  if (value === '') return { balance: 0, scale: 0 }
  const parsed = parseInputDecimal(value)
  if (!parsed) throw new RangeError('Invalid monetary input')
  const amount = toMinorUnits(parsed, value.split('.')[1]?.length ?? 0)
  return { balance: amount.raw, scale: amount.scale }
}

export function isMoneyInput(value: string, { positive = false, allowEmpty = false }: { positive?: boolean; allowEmpty?: boolean } = {}): boolean {
  if (value === '') return allowEmpty
  const parsed = parseInputDecimal(value)
  if (!parsed || (positive && !parsed.gt(0))) return false
  try { parseDecimal(value); return true } catch { return false }
}

export function toDecimalString(raw: number, scale: number): string {
  return fromMinorUnits({ raw, scale }).toFixed(scale)
}

/** Display/API compatibility only; use fromMinorUnits for calculations. */
export function toDecimal(raw: number, scale: number): number {
  return toFiniteNumber(fromMinorUnits({ raw, scale }))
}
