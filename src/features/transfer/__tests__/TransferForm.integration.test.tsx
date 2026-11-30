import { describe, it, expect, vi } from 'vitest'
import { waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { renderWithProviders } from '@/testing/render'
import { server } from '@/testing/server'
import { createStore } from '@/app/store'
import { createTransfer, type CreateTransferDto } from '@/entities/transfer'
import { DEFAULT_TRANSFER_FORM_VALUES, TransferForm } from '@/features/transfer'
import {
  createMockAccount,
  mockAccount,
  mockAccountSummary,
} from '@/testing/data/account'
import {
  createMockExchangeRate,
  mockExchangeRate,
} from '@/testing/data/exchange-rate'
import { createMockTransfer } from '@/testing/data/transfer'

const account2 = createMockAccount({
  id: 'account-2',
  name: 'Savings',
  order: 2,
})

describe('TransferForm (integration)', () => {
  it('allows correcting the fee after it makes the derived amount invalid', async () => {
    const onSubmit = vi
      .fn<(values: CreateTransferDto) => Promise<void>>()
      .mockResolvedValue(undefined)
    const user = userEvent.setup()
    const { getByDisplayValue, getByRole } = renderWithProviders(
      <TransferForm
        defaultValues={{
          ...DEFAULT_TRANSFER_FORM_VALUES,
          fromAccount: mockAccount.id,
          toAccount: account2.id,
          fromAmount: '2',
          rate: '1',
          fee: '3',
          feeType: 'from_currency',
        }}
        onSubmit={onSubmit}
      />,
      {
        preloadedState: {
          account: {
            accounts: [mockAccount, account2],
            summary: mockAccountSummary,
            status: 'success',
          },
        },
      }
    )
    const submit = getByRole('button', { name: 'Create transfer' })
    await user.click(submit)
    expect(getByRole('alert')).toHaveTextContent('Invalid number')
    expect(onSubmit).not.toHaveBeenCalled()

    const fee = getByDisplayValue('3')
    await user.clear(fee)
    await user.type(fee, '1')
    await user.click(submit)

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
        rate: 1,
        from: { account: mockAccount.id, value: 2, scale: 0 },
        to: { account: account2.id, value: 1, scale: 0 },
        fee: { value: 1, scale: 0 },
      })
    )
  })

  it.each([
    {
      automatic: 'destination amount',
      values: { fromAmount: '10' },
      expected: { from: 10, to: 10 / 3 },
    },
    {
      automatic: 'source amount',
      values: { toAmount: '100', rate: '3' },
      expected: { from: 100 / 3, to: 100 },
    },
    {
      automatic: 'fee in source currency',
      values: {
        fromAmount: '10',
        toAmount: '29',
        rate: '3',
        fee: '1',
        feeType: 'to_currency' as const,
      },
      expected: { from: 10, to: 29, fee: 1 / 3 },
    },
  ])(
    'submits a repeating decimal in the $automatic',
    async ({ values, expected }) => {
      const plnAmount = {
        ...mockAccount.balance.original,
        currency: { id: 'pln', code: 'PLN', symbol: 'zł', decimal_digits: 2 },
      }
      const plnAccount = createMockAccount({
        id: 'account-pln',
        name: 'PLN account',
        balance: { original: plnAmount, converted: plnAmount },
      })
      const onSubmit = vi
        .fn<(values: CreateTransferDto) => Promise<void>>()
        .mockResolvedValue(undefined)
      const user = userEvent.setup()
      const { getByRole } = renderWithProviders(
        <TransferForm
          defaultValues={{
            ...DEFAULT_TRANSFER_FORM_VALUES,
            fromAccount: plnAccount.id,
            toAccount: mockAccount.id,
            ...values,
          }}
          onSubmit={onSubmit}
        />,
        {
          preloadedState: {
            account: {
              accounts: [plnAccount, mockAccount],
              summary: mockAccountSummary,
              status: 'success',
            },
            exchangeRate: {
              rates: [
                mockExchangeRate,
                createMockExchangeRate({
                  id: 'rate-pln',
                  code: 'PLN',
                  value: 3,
                }),
              ],
              status: 'success',
            },
          },
        }
      )

      await user.click(getByRole('button', { name: 'Create transfer' }))

      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
      const [dto] = onSubmit.mock.calls[0]
      expect(dto.from.account).toBe(plnAccount.id)
      expect(dto.to.account).toBe(mockAccount.id)

      function expectSerializable(
        amount: { value: number; scale: number } | undefined,
        expectedValue: number
      ) {
        if (!amount) throw new Error('Expected a serialized transfer amount')

        expect(Number.isSafeInteger(amount.value)).toBe(true)
        expect(Number.isInteger(amount.scale)).toBe(true)
        expect(amount.scale).toBeGreaterThanOrEqual(0)
        expect(amount.scale).toBeLessThanOrEqual(18)
        expect(amount.value / 10 ** amount.scale).toBeCloseTo(expectedValue, 2)
      }
      expectSerializable(dto.from, expected.from)
      expectSerializable(dto.to, expected.to)
      if (expected.fee !== undefined) expectSerializable(dto.fee, expected.fee)
    }
  )

  it('submit: fills fromAmount, calls POST /transfers, store updated on success', async () => {
    const newTransfer = createMockTransfer({ id: 'transfer-new' })
    server.use(
      http.post('http://localhost/v1/transfers', async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>
        expect(body.from).toBeDefined()
        expect(body.to).toBeDefined()
        expect(body.rate).toBeDefined()
        return HttpResponse.json(newTransfer, { status: 201 })
      })
    )

    const store = createStore({
      account: {
        accounts: [mockAccount, account2],
        summary: mockAccountSummary,
        status: 'success',
      },
      exchangeRate: {
        rates: [mockExchangeRate],
        status: 'success',
      },
    })

    const user = userEvent.setup()
    const { getByRole, getAllByPlaceholderText } = renderWithProviders(
      <TransferForm
        defaultValues={{
          fromAccount: mockAccount.id,
          toAccount: account2.id,
          fromAmount: '',
          toAmount: '',
          rate: '',
          fee: '',
          feeType: 'percent',
        }}
        onSubmit={async (values) => {
          await store.dispatch(createTransfer(values)).unwrap()
        }}
      />,
      { store }
    )

    const amountInputs = getAllByPlaceholderText('0')
    const fromAmountInput = amountInputs[0]
    await user.type(fromAmountInput, '100')
    await user.click(getByRole('button', { name: 'Create transfer' }))

    await waitFor(
      () => {
        const transfers = store.getState().transfer.transfers
        expect(transfers.some((t) => t.id === 'transfer-new')).toBe(true)
      },
      { timeout: 3000 }
    )
  })

  it('submit: API error does not add transfer', async () => {
    server.use(
      http.post('http://localhost/v1/transfers', () =>
        HttpResponse.json(
          { message: 'Server error', statusCode: 500 },
          { status: 500 }
        )
      )
    )

    const store = createStore({
      account: {
        accounts: [mockAccount, account2],
        summary: mockAccountSummary,
        status: 'success',
      },
      exchangeRate: {
        rates: [mockExchangeRate],
        status: 'success',
      },
    })

    const user = userEvent.setup()
    const { getByRole, getAllByPlaceholderText } = renderWithProviders(
      <TransferForm
        defaultValues={{
          fromAccount: mockAccount.id,
          toAccount: account2.id,
          fromAmount: '',
          toAmount: '',
          rate: '',
          fee: '',
          feeType: 'percent',
        }}
        onSubmit={async (values) => {
          try {
            await store.dispatch(createTransfer(values)).unwrap()
          } catch {
            // expected on API error
          }
        }}
      />,
      { store }
    )

    await user.type(getAllByPlaceholderText('0')[0], '50')
    await user.click(getByRole('button', { name: 'Create transfer' }))

    await waitFor(() => {
      expect(store.getState().transfer.transfers).toHaveLength(0)
      expect(store.getState().transfer.status).toBe('failed')
    })
  })
})
