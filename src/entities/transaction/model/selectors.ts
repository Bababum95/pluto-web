import { createSelector } from '@reduxjs/toolkit'

import type { TransactionDto } from './types'
import type { CategoryDto } from '@/entities/category'
import type { RootState } from '@/app/store'
import type { MoneyViewDto } from '@/shared/lib/money'
import { sumTransactionsInCurrency } from './sum-transactions'

export const selectTransactions = (state: RootState) =>
  state.transaction.transactions
export const selectTransactionsStatus = (state: RootState) =>
  state.transaction.status
const selectReportingCurrency = (state: RootState) =>
  state.settings?.settings?.currency ?? selectTransactions(state)[0]?.amount.converted.currency

export const selectTransactionsSummary = createSelector(
  [selectTransactions, selectReportingCurrency, (state: RootState) => state.transaction.summary],
  (transactions, currency, summary) => {
    if (!summary || !currency || summary.currency.code === currency.code) return summary
    const total = sumTransactionsInCurrency(transactions, currency)
    return { total: total.value, total_raw: total.raw, scale: total.scale, currency }
  }
)
export const selectTransactionById =
  (id: string) =>
  (state: RootState): TransactionDto | undefined =>
    state.transaction.transactions.find((t) => t.id === id)
export const selectCurrentTransaction = (
  state: RootState
): TransactionDto | null => state.transaction.current

type TransactionsByCategory = {
  list: Omit<TransactionDto, 'category'>[]
  total: number
  scale: number
  category: CategoryDto
}

export const selectTransactionsByCategory = createSelector(
  [selectTransactions, selectReportingCurrency],
  (transactions, currency): TransactionsByCategory[] => {
    if (!currency) return []
    const groups = new Map<string, Pick<TransactionsByCategory, 'category' | 'list'>>()

    for (const { category, ...transaction } of transactions) {
      const categoryKey = typeof category === 'string' ? category : category.id
      const group = groups.get(categoryKey)
      if (group) group.list.push(transaction)
      else groups.set(categoryKey, { category, list: [transaction] })
    }

    return Array.from(groups.values(), (group) => {
      const { raw: total, scale } = sumTransactionsInCurrency(group.list, currency)
      return { ...group, total, scale }
    })
  }
)

type TransactionsByDay = {
  date: string
  total: Omit<MoneyViewDto, 'value'>
  list: TransactionDto[]
}

export const selectTransactionsByDay = createSelector(
  [selectTransactions, selectReportingCurrency],
  (transactions, currency): TransactionsByDay[] => {
    if (!currency) return []
    const groups: Omit<TransactionsByDay, 'total'>[] = []

    for (const transaction of transactions) {
      const date = new Date(transaction.date).toISOString().slice(0, 10)
      const group = groups.at(-1)
      if (group?.date === date) group.list.push(transaction)
      else groups.push({ date, list: [transaction] })
    }

    return groups.map((group) => ({
      ...group,
      total: sumTransactionsInCurrency(group.list, currency),
    }))
  }
)
