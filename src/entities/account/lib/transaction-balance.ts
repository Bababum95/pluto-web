import { convertMoneyAmount, fromMinorUnits, sumMoney, toDecimal, toMinorUnits } from '@/shared/lib/money'
import type { RateDto } from '@/entities/exchange-rate'
import type { MoneyViewCurrencyDto } from '@/shared/lib/money'
import type {
  AccountDto,
  AccountSummaryDto,
  CurrencyDto,
  TransactionDtoType,
} from '@/shared/api/generated/model'

export function getSignedTransactionAmountRaw(
  type: TransactionDtoType,
  amountRaw: number
): number {
  return type === 'expense' ? -Math.abs(amountRaw) : Math.abs(amountRaw)
}

export function applyTransactionDeltaToAccount(
  account: AccountDto,
  signedDeltaRaw: number,
  rates: RateDto[],
  targetCurrency: MoneyViewCurrencyDto,
  deltaScale = account.balance.original.scale
): AccountDto {
  const previous = account.balance.original
  const delta = toMinorUnits(
    fromMinorUnits({ raw: signedDeltaRaw, scale: deltaScale }),
    previous.scale
  )
  const original = sumMoney([
    previous,
    { ...delta, currency: previous.currency },
  ], previous.currency, previous.scale)
  const { raw: originalRaw, scale, currency } = original

  const converted =
    convertMoneyAmount({
      amountRaw: originalRaw,
      scale,
      sourceCurrency: currency,
      targetCurrency,
      rates,
    }) ?? original

  return {
    ...account,
    balance: { original, converted },
    updatedAt: new Date().toISOString(),
  }
}

export function calculateAccountsSummary(
  accounts: AccountDto[],
  rates: RateDto[],
  targetCurrency: MoneyViewCurrencyDto,
  summaryCurrency: CurrencyDto
): AccountSummaryDto {
  const amounts = []

  for (const account of accounts) {
    if (account.excluded) continue

    const converted = convertMoneyAmount({
      amountRaw: account.balance.original.raw,
      scale: account.balance.original.scale,
      sourceCurrency: account.balance.original.currency,
      targetCurrency,
      rates,
    })

    if (converted) {
      amounts.push(converted)
    }
  }

  const { raw: totalRaw, scale } = sumMoney(amounts, targetCurrency)

  return {
    total_raw: totalRaw,
    total: toDecimal(totalRaw, scale),
    scale,
    currency: summaryCurrency,
  }
}
