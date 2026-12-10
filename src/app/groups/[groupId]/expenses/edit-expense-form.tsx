'use client'

import { useToast } from '@/components/ui/use-toast'
import { RuntimeFeatureFlags } from '@/lib/featureFlags'
import { trpc } from '@/trpc/client'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { ExpenseForm } from './expense-form'

export function EditExpenseForm({
  groupId,
  expenseId,
  runtimeFeatureFlags,
}: {
  groupId: string
  expenseId: string
  runtimeFeatureFlags: RuntimeFeatureFlags
}) {
  const { data: groupData } = trpc.groups.get.useQuery({ groupId })
  const group = groupData?.group

  const { data: categoriesData } = trpc.categories.list.useQuery()
  const categories = categoriesData?.categories

  const { data: expenseData } = trpc.groups.expenses.get.useQuery({
    groupId,
    expenseId,
  })
  const expense = expenseData?.expense

  const { mutateAsync: updateExpenseMutateAsync } =
    trpc.groups.expenses.update.useMutation()
  const { mutateAsync: deleteExpenseMutateAsync } =
    trpc.groups.expenses.delete.useMutation()

  const utils = trpc.useUtils()
  const router = useRouter()
  const { toast } = useToast()
  const t = useTranslations('ClosedGroup')

  // F1: show the server's reason (for example a closed group) and keep the
  // form and its input on screen. Returns false when the request failed.
  const runMutation = async (mutation: () => Promise<unknown>) => {
    try {
      await mutation()
      return true
    } catch (error) {
      toast({
        title: t('ExpenseErrorToast.title'),
        description: error instanceof Error ? error.message : undefined,
        variant: 'destructive',
      })
      return false
    }
  }

  if (!group || !categories || !expense) return null

  return (
    <ExpenseForm
      group={group}
      expense={expense}
      categories={categories}
      onSubmit={async (expenseFormValues, participantId) => {
        const saved = await runMutation(() =>
          updateExpenseMutateAsync({
            expenseId,
            groupId,
            expenseFormValues,
            participantId,
          }),
        )
        if (!saved) return
        utils.groups.expenses.invalidate()
        utils.groups.stats.invalidate()
        router.push(`/groups/${group.id}`)
      }}
      onDelete={async (participantId) => {
        const deleted = await runMutation(() =>
          deleteExpenseMutateAsync({
            expenseId,
            groupId,
            participantId,
          }),
        )
        if (!deleted) return
        utils.groups.expenses.invalidate()
        utils.groups.stats.invalidate()
        router.push(`/groups/${group.id}`)
      }}
      runtimeFeatureFlags={runtimeFeatureFlags}
    />
  )
}
