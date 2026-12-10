'use client'

import { GroupForm } from '@/components/group-form'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { RuntimeFeatureFlags } from '@/lib/featureFlags'
import { trpc } from '@/trpc/client'
import { useTranslations } from 'next-intl'
import { GroupClosedToggleButton } from '../closed-group-notice'
import { useCurrentGroup } from '../current-group-context'

export const EditGroup = ({
  runtimeFeatureFlags,
}: {
  runtimeFeatureFlags: RuntimeFeatureFlags
}) => {
  const { groupId, group: currentGroup } = useCurrentGroup()
  const { data, isLoading } = trpc.groups.getDetails.useQuery({ groupId })
  const { mutateAsync } = trpc.groups.update.useMutation()
  const utils = trpc.useUtils()
  const t = useTranslations('ClosedGroup')

  if (isLoading) return <></>

  // F1: read from the shared `groups.get` query (see layout.client.tsx), the
  // same source the "Closed" banner uses.
  const isClosed = !!currentGroup?.closedAt

  return (
    <>
      <GroupForm
        group={data?.group}
        onSubmit={async (groupFormValues, participantId) => {
          await mutateAsync({ groupId, participantId, groupFormValues })
          await utils.groups.invalidate()
        }}
        protectedParticipantIds={data?.participantsWithExpenses}
        enableGroupDeletion={runtimeFeatureFlags.enableGroupDeletion}
      />

      {currentGroup && (
        <Card className="mt-8" data-testid="close-group-settings">
          <CardHeader>
            <CardTitle>{t('Settings.title')}</CardTitle>
            <CardDescription>
              {isClosed
                ? t('Settings.closedDescription')
                : t('Settings.openDescription')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <GroupClosedToggleButton groupId={groupId} closed={isClosed} />
          </CardContent>
        </Card>
      )}
    </>
  )
}
