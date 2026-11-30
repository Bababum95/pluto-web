import { createSlice, type PayloadAction } from '@reduxjs/toolkit'

import { DEFAULT_CURRENCY } from '@/shared/lib/money'

import {
  createTransaction,
  deleteTransaction,
  fetchTransactions,
  updateTransaction,
  setCurrent,
} from './async-thunks'
import type { TransactionState, TransactionDto } from './types'
import { sumTransactionsInCurrency } from './sum-transactions'

const initialState: TransactionState = {
  transactions: [],
  current: null,
  summary: null,
  status: 'idle',
}

function summarize(transactions: TransactionDto[]): NonNullable<TransactionState['summary']> {
  const currency = transactions[0]?.amount.converted.currency
  if (!currency) return { total: 0, total_raw: 0, scale: 0, currency: DEFAULT_CURRENCY }
  const total = sumTransactionsInCurrency(transactions, currency)
  return { total: total.value, total_raw: total.raw, scale: total.scale, currency }
}

export const transactionSlice = createSlice({
  name: 'transaction',
  initialState,
  reducers: {
    setTransactions: (state, action: PayloadAction<TransactionDto[]>) => {
      state.transactions = action.payload
      state.summary = summarize(state.transactions)
    },
    addTransaction: (state, action: PayloadAction<TransactionDto>) => {
      const exists = state.transactions.find((t) => t.id === action.payload.id)
      if (exists) {
        Object.assign(exists, action.payload)
      } else {
        state.transactions.push(action.payload)
      }
      state.summary = summarize(state.transactions)
    },
    updateTransactionLocal: (state, action: PayloadAction<TransactionDto>) => {
      const idx = state.transactions.findIndex(
        (t) => t.id === action.payload.id
      )
      if (idx !== -1) {
        state.transactions[idx] = action.payload
      }
      state.summary = summarize(state.transactions)
    },
    removeTransaction: (state, action: PayloadAction<string>) => {
      state.transactions = state.transactions.filter(
        (t) => t.id !== action.payload
      )
      state.summary = summarize(state.transactions)
    },
    clearTransactions: (state) => {
      state.transactions = []
      state.summary = null
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchTransactions.pending, (state, action) => {
        state.status = 'pending'

        if (action.meta.arg?.clear) {
          state.transactions = []
          state.summary = state.summary
            ? { ...state.summary, total: 0, total_raw: 0 }
            : null
        }
      })
      .addCase(fetchTransactions.fulfilled, (state, action) => {
        state.status = 'success'
        state.transactions = action.payload
        state.summary = summarize(state.transactions)
      })
      .addCase(fetchTransactions.rejected, (state, action) => {
        if (action.error.name === 'AbortError') {
          return
        }
        state.status = 'failed'
      })
      .addCase(createTransaction.pending, (state) => {
        state.status = 'pending'
      })
      .addCase(createTransaction.fulfilled, (state, action) => {
        state.status = 'success'

        if (!action.payload.insert) return

        const transaction = action.payload.transaction
        state.transactions.unshift(transaction)

        state.summary = summarize(state.transactions)
      })
      .addCase(createTransaction.rejected, (state) => {
        state.status = 'failed'
      })
      .addCase(updateTransaction.fulfilled, (state, action) => {
        const transaction = action.payload.transaction
        const idx = state.transactions.findIndex((t) => t.id === transaction.id)
        if (idx !== -1) {
          state.transactions[idx] = transaction
          state.summary = summarize(state.transactions)
        }
      })
      .addCase(deleteTransaction.fulfilled, (state, action) => {
        state.transactions = state.transactions.filter(
          (t) => t.id !== action.meta.arg
        )
        state.summary = summarize(state.transactions)
      })
      .addCase(setCurrent.pending, (state, action) => {
        if (action.meta.arg !== state.current?.id) {
          state.current = null
        }
      })
      .addCase(setCurrent.fulfilled, (state, action) => {
        if (action.meta.arg !== state.current?.id) {
          state.current = action.payload
        }
      })
  },
})

export const {
  setTransactions,
  addTransaction,
  updateTransactionLocal,
  removeTransaction,
  clearTransactions,
} = transactionSlice.actions

export const transactionReducer = transactionSlice.reducer
export default transactionReducer
