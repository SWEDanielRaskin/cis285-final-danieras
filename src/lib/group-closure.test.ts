import {
  assertGroupOpen,
  GROUP_CLOSED_MESSAGE,
  GroupClosedError,
  isGroupClosed,
} from './group-closure'

describe('F1 isGroupClosed', () => {
  it('is false for an open group (closedAt is null)', () => {
    expect(isGroupClosed({ closedAt: null })).toBe(false)
  })

  it('is false when closedAt is missing', () => {
    expect(isGroupClosed({})).toBe(false)
  })

  it('is true for a closed group (closedAt is a date)', () => {
    expect(isGroupClosed({ closedAt: new Date('2026-12-01T10:00:00Z') })).toBe(
      true,
    )
  })
})

describe('F1 assertGroupOpen', () => {
  it('does nothing for an open group', () => {
    expect(() => assertGroupOpen({ closedAt: null })).not.toThrow()
  })

  it('throws GroupClosedError with the user-facing message for a closed group', () => {
    const closed = { closedAt: new Date('2026-12-01T10:00:00Z') }
    expect(() => assertGroupOpen(closed)).toThrow(GroupClosedError)
    expect(() => assertGroupOpen(closed)).toThrow(GROUP_CLOSED_MESSAGE)
  })
})
