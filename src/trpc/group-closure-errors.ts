import { GroupClosedError, GroupNotFoundError } from '@/lib/group-closure'
import { TRPCError } from '@trpc/server'

/**
 * Turns the data layer's group-closure errors (F1) into tRPC errors the client
 * can show: a closed group is FORBIDDEN, an unknown group NOT_FOUND. Any other
 * error is rethrown unchanged.
 */
export function rethrowGroupClosureError(error: unknown): never {
  if (error instanceof GroupClosedError) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: error.message,
      cause: error,
    })
  }
  if (error instanceof GroupNotFoundError) {
    throw new TRPCError({
      code: 'NOT_FOUND',
      message: error.message,
      cause: error,
    })
  }
  throw error
}
