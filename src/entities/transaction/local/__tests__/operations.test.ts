import { describe, it, expect, vi, beforeEach } from 'vitest'

import { db } from '@/shared/lib/local-storage/db'
import { mockAccount } from '@/testing/data/account'
import { mockCategory } from '@/testing/data/category'
import { mockSettings } from '@/testing/data/settings'
import { mockTag } from '@/testing/data/tag'
import { createMockTransaction } from '@/testing/data/transaction'

vi.mock('@/shared/lib/local-storage/config', () => ({
  LOCAL_DATA_MODE: 'dexie',
}))

vi.mock('@/shared/lib/local-storage/temp-id', () => ({
  generateTempEntityId: () => 'temp-txn-1',
}))

vi.mock('@/entities/account/local/repository', () => ({
  accountRepository: {
    getById: vi.fn(),
    getAll: vi.fn(),
    save: vi.fn(),
  },
}))

vi.mock('@/entities/category/local/repository', () => ({
  categoryRepository: {
    getById: vi.fn(),
  },
}))

vi.mock('@/entities/tag/local/repository', () => ({
  tagRepository: {
    getById: vi.fn(),
  },
}))

vi.mock('../outbox-helpers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../outbox-helpers')>()
  return {
    ...actual,
    enqueueCreateTransaction: vi.fn(),
    enqueueUpdateTransaction: vi.fn(),
    enqueueDeleteTransaction: vi.fn(),
  }
})

import { accountRepository } from '@/entities/account/local/repository'
import { categoryRepository } from '@/entities/category/local/repository'
import { tagRepository } from '@/entities/tag/local/repository'

import {
  enqueueCreateTransaction,
  enqueueDeleteTransaction,
  enqueueUpdateTransaction,
} from '../outbox-helpers'
import { transactionLocalApi } from '../operations'
import { transactionRepository } from '../repository'

describe('transactionLocalApi', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    await db.transactions.clear()

    vi.mocked(accountRepository.getById).mockResolvedValue(mockAccount)
    vi.mocked(accountRepository.getAll).mockResolvedValue([mockAccount])
    vi.mocked(accountRepository.save).mockResolvedValue()
    vi.mocked(categoryRepository.getById).mockResolvedValue(mockCategory)
    vi.mocked(tagRepository.getById).mockResolvedValue(mockTag)
    vi.mocked(enqueueCreateTransaction).mockResolvedValue()
    vi.mocked(enqueueUpdateTransaction).mockResolvedValue()
    vi.mocked(enqueueDeleteTransaction).mockResolvedValue()
  })

  describe('create', () => {
    it('persists transaction, enqueues outbox, and returns mutation response', async () => {
      const result = await transactionLocalApi.create({
        data: {
          account: mockAccount.id,
          category: mockCategory.id,
          amount: 50,
          scale: 0,
          date: '2024-01-15',
          type: 'expense',
          comment: 'Coffee',
          tags: [mockTag.id],
        },
        rates: [],
        settingsCurrency: mockSettings.currency,
        settings: mockSettings,
      })

      expect(result.transaction.id).toBe('temp-txn-1')
      expect(result.accounts).toHaveLength(1)
      expect(result.summary).toBeDefined()
      expect(enqueueCreateTransaction).toHaveBeenCalledWith(
        'temp-txn-1',
        expect.objectContaining({ amount: 50, type: 'expense' })
      )
      expect(accountRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          balance: expect.objectContaining({
            original: expect.objectContaining({
              value: 950,
              raw: 95000,
              scale: 2,
            }),
          }),
        })
      )

      const saved = await transactionRepository.getById('temp-txn-1')
      expect(saved?.comment).toBe('Coffee')
    })

    it('does not save or enqueue a transaction if the updated balance overflows', async () => {
      const maximumBalance = {
        ...mockAccount.balance.original,
        raw: Number.MAX_SAFE_INTEGER,
        value: Number.MAX_SAFE_INTEGER,
        scale: 0,
      }
      vi.mocked(accountRepository.getById).mockResolvedValue({
        ...mockAccount,
        balance: { original: maximumBalance, converted: maximumBalance },
      })

      await expect(
        transactionLocalApi.create({
          data: {
            account: mockAccount.id,
            category: mockCategory.id,
            amount: 1,
            scale: 0,
            type: 'income',
          },
          rates: [],
          settingsCurrency: mockSettings.currency,
          settings: mockSettings,
        })
      ).rejects.toThrow()

      expect.soft(await transactionRepository.getById('temp-txn-1')).toBeNull()
      expect.soft(enqueueCreateTransaction).not.toHaveBeenCalled()
      expect(accountRepository.save).not.toHaveBeenCalled()
    })

    it('rolls back the balance and transaction if queuing the create fails', async () => {
      const { accountRepository: actualAccountRepository } =
        await vi.importActual<typeof import('@/entities/account/local/repository')>(
          '@/entities/account/local/repository'
        )
      await actualAccountRepository.save(mockAccount)
      vi.mocked(accountRepository.save).mockImplementationOnce(actualAccountRepository.save)
      vi.mocked(enqueueCreateTransaction).mockRejectedValueOnce(new Error('Outbox write failed'))

      try {
        await expect(
          transactionLocalApi.create({
            data: {
              account: mockAccount.id,
              category: mockCategory.id,
              amount: 50,
              scale: 0,
              type: 'expense',
            },
            rates: [],
            settingsCurrency: mockSettings.currency,
            settings: mockSettings,
          })
        ).rejects.toThrow('Outbox write failed')

        expect(await transactionRepository.getById('temp-txn-1')).toBeNull()
        expect((await actualAccountRepository.getById(mockAccount.id))?.balance)
          .toEqual(mockAccount.balance)
      } finally {
        await actualAccountRepository.delete(mockAccount.id)
      }
    })

    it('rounds a half-cent expense to the account scale before updating its balance', async () => {
      const result = await transactionLocalApi.create({
        data: {
          account: mockAccount.id,
          category: mockCategory.id,
          amount: 5,
          scale: 3,
          type: 'expense',
        },
        rates: [],
        settingsCurrency: mockSettings.currency,
        settings: mockSettings,
      })

      expect(result.transaction.amount.original).toMatchObject({
        value: 0.005,
        raw: 5,
        scale: 3,
      })
      expect(result.accounts[0].balance.original).toMatchObject({
        value: 999.99,
        raw: 99999,
        scale: 2,
      })
    })

    it('throws when account is missing', async () => {
      vi.mocked(accountRepository.getById).mockResolvedValue(null)

      await expect(
        transactionLocalApi.create({
          data: {
            account: 'missing',
            category: mockCategory.id,
            amount: 50,
            scale: 0,
            type: 'expense',
          },
          rates: [],
          settingsCurrency: mockSettings.currency,
          settings: mockSettings,
        })
      ).rejects.toThrow('Account not found')
    })

    it('throws when category is missing', async () => {
      vi.mocked(categoryRepository.getById).mockResolvedValue(null)

      await expect(
        transactionLocalApi.create({
          data: {
            account: mockAccount.id,
            category: 'missing',
            amount: 50,
            scale: 0,
            type: 'expense',
          },
          rates: [],
          settingsCurrency: mockSettings.currency,
          settings: mockSettings,
        })
      ).rejects.toThrow('Category not found')
    })
  })

  describe('update', () => {
    it('updates transaction locally and enqueues outbox operation', async () => {
      const existing = createMockTransaction({ id: 'tx-1', comment: 'Old' })
      await transactionRepository.save(existing)

      const result = await transactionLocalApi.update({
        id: 'tx-1',
        data: {
          account: mockAccount.id,
          category: mockCategory.id,
          amount: 75,
          scale: 0,
          date: '2024-02-01',
          type: 'expense',
          comment: 'Updated',
          tags: [],
        },
      })

      expect(result.transaction.comment).toBe('Updated')
      expect(enqueueUpdateTransaction).toHaveBeenCalled()
    })
  })

  describe('delete', () => {
    it('removes transaction locally and enqueues outbox operation', async () => {
      await transactionRepository.save(createMockTransaction({ id: 'tx-del' }))

      await transactionLocalApi.delete('tx-del')

      expect(await transactionRepository.getById('tx-del')).toBeNull()
      expect(enqueueDeleteTransaction).toHaveBeenCalledWith('tx-del')
    })
  })
})
