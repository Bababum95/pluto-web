import { revalidateLogic, useForm } from '@tanstack/react-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import type { FC } from 'react'

import { Button } from '@/shared/ui/button'
import { ButtonGroup } from '@/shared/ui/button-group'
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/card'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui/select'
import { SelectAccount } from '@/features/account'
import { MoneyField } from '@/features/money'
import { DEFAULT_CURRENCY, isMoneyInput } from '@/shared/lib/money'
import { parseInputDecimal, sanitizeDecimal, type Decimal } from '@/shared/lib/numbers'
import { getFormFieldErrorMessage } from '@/shared/lib/react/form/getFormFieldErrorMessage'
import { useAppSelector } from '@/app/store'
import { selectAccounts } from '@/entities/account'
import type { AccountDto } from '@/entities/account'
import { selectExchangeRates, type RateDto } from '@/entities/exchange-rate'
import type {
  CreateTransferDto,
  FeeType,
  TransferFormValues,
} from '@/entities/transfer'

import {
  calculateTransferRate,
  deriveFromAmount,
  deriveToAmount,
  toDtoAmount,
  normalizeFeeToFrom,
} from '../../lib'

import { RateField } from './rate-field'

type Props = {
  defaultValues: TransferFormValues
  onSubmit: (values: CreateTransferDto) => Promise<void>
  submitLabel?: string
}

const getCurrencyCode = (accounts: AccountDto[], account: string): string => {
  return (
    accounts.find((acc) => acc.id === account)?.balance.original.currency
      ?.code ?? DEFAULT_CURRENCY.code
  )
}

function serializeAmount(value: Decimal | null) {
  if (!value?.gt(0)) return null
  try {
    return toDtoAmount(value)
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    return null
  }
}

function buildTransferDto(
  values: TransferFormValues,
  accounts: AccountDto[],
  rates: RateDto[]
): CreateTransferDto | 'fromAmount' | 'toAmount' | 'rate' | 'fee' {
  const fee = parseInputDecimal(values.fee ?? '')
  const amounts = {
    from: parseInputDecimal(values.fromAmount ?? ''),
    to: parseInputDecimal(values.toAmount ?? ''),
  }
  const rate = values.rate
    ? parseInputDecimal(values.rate)
    : calculateTransferRate({
        rates,
        fee: { value: fee, type: values.feeType },
        from: {
          value: amounts.from,
          code: getCurrencyCode(accounts, values.fromAccount),
        },
        to: {
          value: amounts.to,
          code: getCurrencyCode(accounts, values.toAccount),
        },
      })
  const apiRate = rate?.toNumber()
  if (!rate || apiRate === undefined || !Number.isFinite(apiRate) || apiRate <= 0) {
    return 'rate'
  }

  const from = deriveFromAmount({ ...amounts, rate, fee, feeType: values.feeType })
  const to = deriveToAmount({ from, to: amounts.to, rate, fee, feeType: values.feeType })
  const fromAmount = serializeAmount(from)
  if (!from || !fromAmount?.value) return 'fromAmount'
  const toAmount = serializeAmount(to)
  if (!toAmount?.value) return 'toAmount'

  const dto: CreateTransferDto = {
    rate: apiRate,
    from: { account: values.fromAccount, ...fromAmount },
    to: { account: values.toAccount, ...toAmount },
  }
  if (fee?.gt(0)) {
    const normalizedFee = serializeAmount(normalizeFeeToFrom(fee, from, rate, values.feeType))
    if (!normalizedFee?.value) return 'fee'
    dto.fee = normalizedFee
  }
  return dto
}

export const TransferForm: FC<Props> = ({
  defaultValues,
  onSubmit,
  submitLabel,
}) => {
  const { t } = useTranslation()
  const accounts = useAppSelector(selectAccounts)
  const rates = useAppSelector(selectExchangeRates)
  const invalidNumber = t('forms.validation.invalidNumber')
  const optionalAmount = z.string().nullish().refine(
    (value) => !value || isMoneyInput(value, { positive: true }),
    { message: invalidNumber }
  )

  const form = useForm({
    validationLogic: revalidateLogic({ mode: 'submit', modeAfterSubmission: 'change' }),
    validators: {
      onDynamic: z
        .object({
          fromAccount: z
            .string()
            .min(1, { message: t('forms.validation.required') }),
          toAccount: z
            .string()
            .min(1, { message: t('forms.validation.required') }),
          fromAmount: optionalAmount,
          toAmount: optionalAmount,
          rate: z.string().nullish().refine((value) => {
            if (!value) return true
            const rate = parseInputDecimal(value)?.toNumber()
            return rate !== undefined && Number.isFinite(rate) && rate > 0
          }, { message: invalidNumber }),
          fee: z.string().nullish().refine(
            (value) => !value || (isMoneyInput(value) && !value.startsWith('-')),
            { message: invalidNumber }
          ),
          feeType: z.enum(['percent', 'from_currency', 'to_currency']),
        })
        .superRefine((data, ctx) => {
          if (ctx.issues.length) return
          if (!data.fromAmount && !data.toAmount) {
            ctx.addIssue({
              code: 'custom',
              message: t('forms.validation.required'),
              path: ['fromAmount'],
            })
            return
          }
          const dto = buildTransferDto(data, accounts, rates)
          if (typeof dto === 'string') {
            ctx.addIssue({ code: 'custom', message: invalidNumber, path: [dto] })
          }
        }),
    },
    defaultValues,
    onSubmit: async ({ value }) => {
      const dto = buildTransferDto(value, accounts, rates)
      if (typeof dto !== 'string') await onSubmit(dto)
    },
  })

  return (
    <form
      className="flex flex-1 flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        form.handleSubmit()
      }}
    >
      <FieldSet disabled={form.state.isSubmitting}>
        <Card size="sm">
          <CardHeader>
            <CardTitle>{t('transfers.fields.from')}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <form.Field
              name="fromAccount"
              children={(field) => (
                <SelectAccount
                  value={field.state.value}
                  onChange={(id) => field.handleChange(id)}
                  isError={
                    field.state.meta.isTouched && !field.state.meta.isValid
                  }
                  errorMessage={t('forms.validation.required')}
                />
              )}
            />
            <form.Subscribe
              selector={(state) => state.values.fromAccount}
              children={(account) => (
                <form.Field
                  name="fromAmount"
                  children={(field) => (
                    <MoneyField
                      label={t('common.fields.amount')}
                      inputProps={{
                        value: field.state.value ?? '',
                        onChange: (value) => field.handleChange(value),
                      }}
                      isError={
                        field.state.meta.isTouched && !field.state.meta.isValid
                      }
                      errorMessage={getFormFieldErrorMessage(
                        field.state.meta.errors
                      )}
                      currency={
                        accounts.find((acc) => acc.id === account)?.balance
                          .original.currency?.code
                      }
                    />
                  )}
                />
              )}
            />
          </CardContent>
        </Card>

        <FieldGroup className="flex-row gap-3">
          <form.Subscribe
            selector={(state) => ({
              fromAmount: state.values.fromAmount,
              toAmount: state.values.toAmount,
              fee: state.values.fee,
              feeType: state.values.feeType,
              fromAccount: state.values.fromAccount,
              toAccount: state.values.toAccount,
            })}
          >
            {(values) => (
              <form.Field name="rate">
                {(field) => (
                  <RateField
                    label={t('transfers.fields.rate')}
                    errorMessage={getFormFieldErrorMessage(field.state.meta.errors)}
                    value={field.state.value ?? ''}
                    onChange={field.handleChange}
                    onBlur={field.handleBlur}
                    {...values}
                  />
                )}
              </form.Field>
            )}
          </form.Subscribe>

          <form.Field name="fee">
            {(fee) => (
              <Field>
                <FieldLabel>{t('transfers.fields.fee')}</FieldLabel>
                <ButtonGroup className="w-full">
                  <Input
                    type="text"
                    inputMode="decimal"
                    placeholder="0"
                    size="sm"
                    value={fee.state.value ?? ''}
                    onChange={(evt) =>
                      fee.handleChange(sanitizeDecimal(evt.target.value))
                    }
                    className="flex-1"
                    onBlur={fee.handleBlur}
                    aria-invalid={!fee.state.meta.isValid}
                  />
                  <form.Subscribe
                    selector={(state) => ({
                      from: state.values.fromAccount,
                      to: state.values.toAccount,
                    })}
                    children={({ from, to }) => (
                      <form.Field
                        name="feeType"
                        children={(field) => {
                          const fromCode = getCurrencyCode(accounts, from)
                          const toCode = getCurrencyCode(accounts, to)

                          return (
                            <Select
                              value={field.state.value ?? ''}
                              onValueChange={(value) => {
                                field.handleChange(value as FeeType)
                              }}
                            >
                              <SelectTrigger className="w-auto min-w-16" size="sm">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectGroup>
                                  <SelectItem value="percent">%</SelectItem>
                                  {(fromCode || toCode) && <SelectSeparator />}
                                  {fromCode && (
                                    <SelectItem value="from_currency">
                                      {fromCode}
                                    </SelectItem>
                                  )}
                                  {toCode && fromCode !== toCode && (
                                    <SelectItem value="to_currency">
                                      {toCode}
                                    </SelectItem>
                                  )}
                                </SelectGroup>
                              </SelectContent>
                            </Select>
                          )
                        }}
                      />
                    )}
                  />
                </ButtonGroup>
                <FieldError>{getFormFieldErrorMessage(fee.state.meta.errors)}</FieldError>
              </Field>
            )}
          </form.Field>
        </FieldGroup>

        <Card size="sm">
          <CardHeader>
            <CardTitle>{t('transfers.fields.to')}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <form.Field
              name="toAccount"
              children={(field) => (
                <SelectAccount
                  value={field.state.value}
                  onChange={(id) => field.handleChange(id)}
                  isError={
                    field.state.meta.isTouched && !field.state.meta.isValid
                  }
                  errorMessage={t('forms.validation.required')}
                />
              )}
            />
            <form.Subscribe
              selector={(state) => state.values.toAccount}
              children={(account) => (
                <form.Field
                  name="toAmount"
                  children={(field) => (
                    <MoneyField
                      label={t('common.fields.amount')}
                      inputProps={{
                        value: field.state.value ?? '',
                        onChange: (value) => field.handleChange(value),
                      }}
                      isError={
                        field.state.meta.isTouched && !field.state.meta.isValid
                      }
                      errorMessage={getFormFieldErrorMessage(
                        field.state.meta.errors
                      )}
                      currency={
                        accounts.find((acc) => acc.id === account)?.balance
                          .original.currency?.code
                      }
                    />
                  )}
                />
              )}
            />
          </CardContent>
        </Card>
      </FieldSet>

      <form.Subscribe
        selector={(state) => [state.canSubmit, state.isSubmitting]}
        children={([canSubmit, isSubmitting]) => (
          <Button
            type="submit"
            className="mt-auto w-full"
            disabled={!canSubmit}
            isLoading={isSubmitting as boolean}
          >
            {submitLabel ?? t('transfers.actions.submit')}
          </Button>
        )}
      />
    </form>
  )
}
