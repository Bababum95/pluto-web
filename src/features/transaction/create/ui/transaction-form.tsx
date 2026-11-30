import { useForm } from '@tanstack/react-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import dayjs from '@/shared/lib/date/dayjs'
import { Button } from '@/shared/ui/button'
import { FormField } from '@/shared/ui/forms/form-field'
import { FieldLabel, Field } from '@/shared/ui/field'
import { SelectAccount } from '@/features/account'
import { CategoryPicker } from '@/features/category'
import { TagPicker } from '@/features/tag'
import { DatePicker } from '@/shared/ui/date-picker'
import { MoneyField } from '@/features/money/components/MoneyField'
import { TransactionTypeToggle } from '@/features/transaction-type'
import { useAppSelector } from '@/app/store/hooks'
import { selectAccounts } from '@/entities/account'
import { getFormFieldErrorMessage } from '@/shared/lib/react/form/getFormFieldErrorMessage'
import { isMoneyInput } from '@/shared/lib/money'
import type { TransactionFormType } from '@/entities/transaction'

type TransactionFormProps = {
  defaultValues: TransactionFormType
  onSubmit: (values: TransactionFormType) => Promise<void>
  submitLabel?: string
  amountCurrency?: string
}

export function TransactionForm({
  defaultValues,
  onSubmit,
  submitLabel,
  amountCurrency,
}: TransactionFormProps) {
  const { t } = useTranslation()
  const accounts = useAppSelector(selectAccounts)

  const form = useForm({
    validators: {
      onSubmit: z.object({
        amount: z
          .string()
          .min(1, { message: t('forms.validation.required') })
          .refine((value) => value === '' || isMoneyInput(value, { positive: true }), {
            message: t('forms.validation.invalidNumber'),
          }),
        comment: z.string(),
        account: z.string().min(1, {
          message: t('forms.validation.required'),
        }),
        category: z.string().min(1, {
          message: t('forms.validation.required'),
        }),
        tags: z.array(z.string()),
        date: z
          .date({ message: t('forms.validation.date.required') })
          .refine((date) => !dayjs(date).isAfter(dayjs(), 'day'), {
            message: t('forms.validation.date.inFuture'),
          }),
      }),
    },
    defaultValues,
    onSubmit: async ({ value }) => await onSubmit(value),
  })

  return (
    <form
      className="flex flex-col gap-4 pt-2 flex-1 pb-14"
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        form.handleSubmit()
      }}
    >
      <form.Subscribe
        selector={(state) => state.values.account}
        children={(account) => (
          <form.Field
            name="amount"
            children={(field) => (
              <MoneyField
                inputProps={{
                  value: field.state.value,
                  onChange: (value) => field.handleChange(value),
                }}
                isError={
                  field.state.meta.isTouched && !field.state.meta.isValid
                }
                errorMessage={getFormFieldErrorMessage(field.state.meta.errors)}
                currency={
                  accounts.find((acc) => acc.id === account)?.balance.original
                    .currency?.code ?? amountCurrency
                }
              />
            )}
          />
        )}
      />
      <form.Field
        name="account"
        children={(field) => (
          <SelectAccount
            value={field.state.value}
            onChange={(value) => field.handleChange(value)}
            errorMessage={getFormFieldErrorMessage(field.state.meta.errors)}
            isError={field.state.meta.isTouched && !field.state.meta.isValid}
          />
        )}
      />
      <Field>
        <FieldLabel>{t('transactions.types.label')}</FieldLabel>
        <TransactionTypeToggle />
      </Field>
      <form.Field
        name="category"
        children={(field) => (
          <CategoryPicker
            value={field.state.value}
            onChange={(value) => field.handleChange(value)}
            isError={field.state.meta.isTouched && !field.state.meta.isValid}
            errorMessage={getFormFieldErrorMessage(field.state.meta.errors)}
          />
        )}
      />
      <form.Field
        name="tags"
        children={(field) => (
          <TagPicker
            values={field.state.value}
            onChange={(value) => field.handleChange(value)}
            multiple
          />
        )}
      />
      <form.Field
        name="date"
        children={(field) => (
          <DatePicker
            value={field.state.value}
            onChange={(value) => {
              if (value) field.handleChange(value)
            }}
            isError={field.state.meta.isTouched && !field.state.meta.isValid}
            errorMessage={getFormFieldErrorMessage(field.state.meta.errors)}
            label={t('common.fields.date')}
          />
        )}
      />
      <form.Field
        name="comment"
        children={(field) => (
          <FormField field={field} label={t('common.fields.comment')} />
        )}
      />
      <form.Subscribe
        selector={(state) => [state.canSubmit, state.isSubmitting]}
        children={([canSubmit, isSubmitting]) => (
          <Button
            type="submit"
            className="fixed bottom-4 left-4 right-4 rounded-3xl"
            disabled={!canSubmit}
            disabledStyle="bg-muted text-muted-foreground"
            isLoading={isSubmitting}
          >
            {submitLabel ?? t('transactions.create')}
          </Button>
        )}
      />
    </form>
  )
}
