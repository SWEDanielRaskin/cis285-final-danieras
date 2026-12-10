import { setGroupClosed } from '@/lib/api'
import { rethrowGroupClosureError } from '@/trpc/group-closure-errors'
import { baseProcedure } from '@/trpc/init'
import { z } from 'zod'

/** F1: close (`closed: true`) or reopen (`closed: false`) a group. */
export const setGroupClosedProcedure = baseProcedure
  .input(
    z.object({
      groupId: z.string().min(1),
      closed: z.boolean(),
    }),
  )
  .mutation(async ({ input: { groupId, closed } }) => {
    try {
      await setGroupClosed(groupId, closed)
    } catch (error) {
      rethrowGroupClosureError(error)
    }
    return {}
  })
