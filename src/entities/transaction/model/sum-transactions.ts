import { sumMoney, type Money, type MoneyCurrency } from '@/shared/lib/money'

import type { TransactionDto } from './types'

export function sumTransactionsInCurrency<C extends MoneyCurrency>(
  transactions: readonly Pick<TransactionDto, 'amount'>[],
  currency: C
) {
  const amounts: Money[] = []
  for (const { amount } of transactions) {
    if (amount.original.currency.code === currency.code) {
      amounts.push(amount.original)
    } else if (amount.converted.currency.code === currency.code) {
      amounts.push(amount.converted)
    }
  }
  return sumMoney(amounts, currency)
}
