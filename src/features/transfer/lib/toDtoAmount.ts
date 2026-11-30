import { decimal, type DecimalValue } from '@/shared/lib/numbers'
import { MAX_MONEY_SCALE, toMinorUnits } from '@/shared/lib/money'

/** API calls the integer coefficient "value" rather than "raw". */
export const toDtoAmount = (amount: DecimalValue, scale?: number) => {
  const value = decimal(amount)
  if (scale === undefined) {
    scale = Math.min(value.decimalPlaces(), MAX_MONEY_SCALE)
    // Derived amounts may have repeating decimals. Keep the highest safe scale.
    while (
      scale > 0 &&
      value.abs().mul(`1e${scale}`).toDecimalPlaces(0).gt(Number.MAX_SAFE_INTEGER)
    ) {
      scale--
    }
  }
  const minor = toMinorUnits(value, scale)
  return { value: minor.raw, scale: minor.scale }
}
