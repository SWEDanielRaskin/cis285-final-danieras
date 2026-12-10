'use client'

import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { useToast } from '@/components/ui/use-toast'
import { formatDate } from '@/lib/utils'
import { trpc } from '@/trpc/client'
import { Loader2, Lock, LockOpen } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useState } from 'react'
import { useCurrentGroup } from './current-group-context'

/**
 * F1: closes or reopens the current group. Used by the "Closed" banner and by
 * the Settings tab. After the change, every `groups` query is refetched, so
 * the banner and both buttons follow the server's state.
 */
export function GroupClosedToggleButton({
  groupId,
  closed,
}: {
  groupId: string
  /** Whether the group is currently closed; the button does the opposite. */
  closed: boolean
}) {
  const t = useTranslations('ClosedGroup')
  const { toast } = useToast()
  const { mutateAsync } = trpc.groups.setClosed.useMutation()
  const utils = trpc.useUtils()
  const [isSaving, setIsSaving] = useState(false)

  const toggle = async () => {
    setIsSaving(true)
    try {
      await mutateAsync({ groupId, closed: !closed })
      await utils.groups.invalidate()
    } catch {
      toast({
        title: t('ErrorToast.title'),
        description: t('ErrorToast.description'),
        variant: 'destructive',
      })
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Button
      type="button"
      variant={closed ? 'default' : 'destructive'}
      onClick={toggle}
      disabled={isSaving}
    >
      {isSaving ? (
        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
      ) : closed ? (
        <LockOpen className="w-4 h-4 mr-2" />
      ) : (
        <Lock className="w-4 h-4 mr-2" />
      )}
      {closed ? t('reopen') : t('close')}
    </Button>
  )
}

/** F1: the "Closed" banner shown under the header on every group page. */
export const ClosedGroupNotice = () => {
  const { group } = useCurrentGroup()
  const t = useTranslations('ClosedGroup')
  const locale = useLocale()

  if (!group?.closedAt) return null

  return (
    <Card className="border-red-700" data-testid="closed-group-notice">
      <CardHeader>
        <CardTitle className="text-red-700 flex items-center">
          <Lock className="w-5 h-5 mr-2" />
          {t('Notice.title')}
        </CardTitle>
        <CardDescription>
          {t('Notice.description', {
            date: formatDate(group.closedAt, locale, { dateStyle: 'long' }),
          })}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <GroupClosedToggleButton groupId={group.id} closed />
      </CardContent>
    </Card>
  )
}
