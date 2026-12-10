import { setGroupClosed } from '@/lib/api'
import { GroupNotFoundError } from '@/lib/group-closure'
import { createTRPCRouter } from '@/trpc/init'
import { TRPCError } from '@trpc/server'
import { setGroupClosedProcedure } from './setClosed.procedure'

// Relative paths: SWC rewrites `@/` imports, but not jest.mock() arguments.
jest.mock('../../../lib/api', () => ({ setGroupClosed: jest.fn() }))
// The real init.ts registers superjson (ESM-only, which Jest cannot load) and
// the Prisma Decimal type. A plain tRPC instance runs the same procedure, with
// the same zod input and error mapping, without them.
jest.mock('../../init', () => {
  const { initTRPC } = jest.requireActual('@trpc/server')
  const t = initTRPC.create()
  return { baseProcedure: t.procedure, createTRPCRouter: t.router }
})

const caller = createTRPCRouter({
  setClosed: setGroupClosedProcedure,
}).createCaller({})

async function errorCodeOf(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(TRPCError)
    return (error as TRPCError).code
  }
  throw new Error('Expected the call to fail')
}

describe('F1 groups.setClosed', () => {
  beforeEach(() => jest.clearAllMocks())

  it.each([
    ['an empty groupId', { groupId: '', closed: true }],
    ['a missing groupId', { closed: true }],
    ['a non-string groupId', { groupId: 42, closed: true }],
    ['closed given as the string "true"', { groupId: 'abc', closed: 'true' }],
    ['a missing closed flag', { groupId: 'abc' }],
  ])(
    'FR-05: rejects %s with BAD_REQUEST and changes nothing',
    async (_, input) => {
      expect(await errorCodeOf(caller.setClosed(input as never))).toBe(
        'BAD_REQUEST',
      )
      expect(setGroupClosed).not.toHaveBeenCalled()
    },
  )

  it('FR-05: rejects an unknown group with NOT_FOUND', async () => {
    jest
      .mocked(setGroupClosed)
      .mockRejectedValue(new GroupNotFoundError('missing'))

    expect(
      await errorCodeOf(caller.setClosed({ groupId: 'missing', closed: true })),
    ).toBe('NOT_FOUND')
  })

  it.each([true, false])(
    'FR-01/FR-04: passes valid input (closed=%p) to setGroupClosed',
    async (closed) => {
      jest.mocked(setGroupClosed).mockResolvedValue(undefined)

      await expect(
        caller.setClosed({ groupId: 'abc', closed }),
      ).resolves.toEqual({})
      expect(setGroupClosed).toHaveBeenCalledWith('abc', closed)
    },
  )
})
