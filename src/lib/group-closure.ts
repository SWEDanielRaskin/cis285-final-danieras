/**
 * Closing a group (CIS 285 final, feature F1). A closed group's expenses can no
 * longer be created, edited or deleted. Kept free of Prisma and tRPC so the
 * rules can be unit tested and reused by both the data layer and the UI.
 */

export const GROUP_CLOSED_MESSAGE =
  'This group is closed. Reopen it to change expenses.'

/** Thrown by the data layer when an expense change targets a closed group. */
export class GroupClosedError extends Error {
  constructor(message = GROUP_CLOSED_MESSAGE) {
    super(message)
    this.name = 'GroupClosedError'
  }
}

/** Thrown by `setGroupClosed` when the group does not exist. */
export class GroupNotFoundError extends Error {
  constructor(groupId: string) {
    super(`Invalid group ID: ${groupId}`)
    this.name = 'GroupNotFoundError'
  }
}

// `closedAt` may be missing on partial objects; a missing value means open.
type ClosableGroup = { closedAt?: Date | null }

export function isGroupClosed(group: ClosableGroup): boolean {
  return group.closedAt != null
}

/** Throws `GroupClosedError` unless the group is open. */
export function assertGroupOpen(group: ClosableGroup): void {
  if (isGroupClosed(group)) throw new GroupClosedError()
}
