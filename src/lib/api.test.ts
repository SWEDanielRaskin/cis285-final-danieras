import {
  createExpense,
  deleteExpense,
  getGroupExpenses,
  setGroupClosed,
  updateExpense,
} from './api'
import { GroupClosedError, GroupNotFoundError } from './group-closure'
import { prisma } from './prisma'
import { ExpenseFormValues } from './schemas'

jest.mock('./prisma', () => ({
  prisma: {
    $transaction: jest.fn(),
    activity: { create: jest.fn() },
    expense: {
      create: jest.fn(),
      delete: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    group: { findUnique: jest.fn(), updateMany: jest.fn() },
    recurringExpenseLink: { findMany: jest.fn() },
  },
}))

let mockIdCount = 0
jest.mock('./random', () => ({
  randomId: () => `random-id-${++mockIdCount}`,
}))

describe('getGroupExpenses', () => {
  it('copies the documents of a recurring expense to the next occurrence instead of moving them', async () => {
    const document = {
      id: 'document-1',
      url: 'https://example.com/receipt.jpg',
      width: 800,
      height: 600,
      expenseId: 'expense-1',
    }
    const currentFrameExpense = {
      id: 'expense-1',
      groupId: 'group-1',
      title: 'Rent',
      amount: 1000,
      categoryId: 0,
      paidById: 'participant-1',
      recurrenceRule: 'DAILY',
      createdAt: new Date(),
      category: null,
      paidBy: { id: 'participant-1' },
      paidFor: [
        { expenseId: 'expense-1', participantId: 'participant-1', shares: 1 },
      ],
      documents: [document],
    }

    const createExpense = jest.fn(async ({ data }) => ({
      ...currentFrameExpense,
      id: data.id,
      createdAt: new Date(),
    }))
    const transaction = {
      expense: { create: createExpense },
      recurringExpenseLink: { update: jest.fn() },
    }

    jest.mocked(prisma.recurringExpenseLink.findMany).mockResolvedValue([
      {
        id: 'link-1',
        groupId: 'group-1',
        currentFrameExpenseId: 'expense-1',
        // An hour ago, so exactly one daily occurrence is due.
        nextExpenseDate: new Date(Date.now() - 60 * 60 * 1000),
        nextExpenseCreatedAt: null,
        currentFrameExpense,
      },
    ] as never)
    jest
      .mocked(prisma.$transaction)
      .mockImplementation((async (callback: (tx: unknown) => unknown) =>
        callback(transaction)) as never)
    jest.mocked(prisma.expense.findMany).mockResolvedValue([])

    await getGroupExpenses('group-1')

    expect(createExpense).toHaveBeenCalledTimes(1)
    const { documents } = createExpense.mock.calls[0][0].data
    expect(documents).toEqual({
      createMany: {
        data: [
          {
            id: expect.any(String),
            url: document.url,
            width: document.width,
            height: document.height,
          },
        ],
      },
    })
    // Reusing the id would point the existing document at the new expense
    // and take it away from the expense it was uploaded for.
    expect(documents.createMany.data[0].id).not.toBe(document.id)
  })
})

describe('createRecurringExpenses', () => {
  const day = (date: Date) => date.toISOString().slice(0, 10)

  function setUp({
    recurrenceRule,
    expenseDate,
    nextExpenseDate,
    anchorDay,
  }: {
    recurrenceRule: string | null
    expenseDate: Date
    nextExpenseDate: Date
    anchorDay: number | null
  }) {
    const currentFrameExpense = {
      id: 'expense-1',
      groupId: 'group-1',
      title: 'Rent',
      amount: 1000,
      categoryId: 0,
      paidById: 'participant-1',
      recurrenceRule,
      expenseDate,
      createdAt: new Date(),
      category: null,
      paidBy: { id: 'participant-1' },
      paidFor: [],
      documents: [],
    }
    const createExpense = jest.fn(async ({ data }) => ({
      ...currentFrameExpense,
      id: data.id,
      expenseDate: data.expenseDate,
      createdAt: new Date(),
    }))
    const updateLink = jest.fn()
    const transaction = {
      expense: { create: createExpense },
      recurringExpenseLink: { update: updateLink },
    }
    jest.mocked(prisma.recurringExpenseLink.findMany).mockResolvedValue([
      {
        id: 'link-1',
        groupId: 'group-1',
        currentFrameExpenseId: 'expense-1',
        nextExpenseDate,
        nextExpenseCreatedAt: null,
        anchorDay,
        currentFrameExpense,
      },
    ] as never)
    jest
      .mocked(prisma.$transaction)
      .mockImplementation((async (callback: (tx: unknown) => unknown) =>
        callback(transaction)) as never)
    jest.mocked(prisma.expense.findMany).mockResolvedValue([])
    return { createExpense, updateLink }
  }

  beforeEach(() => jest.clearAllMocks())

  it.each([null, 'NONE'])(
    'creates nothing and returns when the rule is %p',
    async (recurrenceRule) => {
      const { createExpense } = setUp({
        recurrenceRule,
        expenseDate: new Date(Date.UTC(2025, 0, 31)),
        nextExpenseDate: new Date(Date.UTC(2025, 1, 28)),
        anchorDay: null,
      })

      await getGroupExpenses('group-1')

      expect(createExpense).not.toHaveBeenCalled()
    },
  )

  it('keeps the stored anchor day across a short month', async () => {
    const { createExpense } = setUp({
      recurrenceRule: 'MONTHLY',
      expenseDate: new Date(Date.UTC(2025, 0, 31)),
      nextExpenseDate: new Date(Date.UTC(2025, 1, 28)),
      anchorDay: 31,
    })

    await getGroupExpenses('group-1')

    const created = createExpense.mock.calls.map(([{ data }]) => data)
    expect(day(created[0].expenseDate)).toBe('2025-02-28')
    expect(day(created[1].expenseDate)).toBe('2025-03-31')
    expect(created[0].recurringExpenseLink.create.anchorDay).toBe(31)
  })

  it('derives the anchor day of a link created before the column existed', async () => {
    const { createExpense, updateLink } = setUp({
      recurrenceRule: 'MONTHLY',
      expenseDate: new Date(Date.UTC(2025, 0, 31)),
      nextExpenseDate: new Date(Date.UTC(2025, 1, 28)),
      anchorDay: null,
    })

    await getGroupExpenses('group-1')

    const created = createExpense.mock.calls.map(([{ data }]) => data)
    expect(day(created[1].expenseDate)).toBe('2025-03-31')
    expect(created[0].recurringExpenseLink.create.anchorDay).toBe(31)
    expect(updateLink.mock.calls[0][0].data.anchorDay).toBe(31)
  })

  it('repeats a yearly expense on 29 February in common years', async () => {
    const { createExpense } = setUp({
      recurrenceRule: 'YEARLY',
      expenseDate: new Date(Date.UTC(2024, 1, 29)),
      nextExpenseDate: new Date(Date.UTC(2025, 1, 28)),
      anchorDay: null,
    })

    await getGroupExpenses('group-1')

    const created = createExpense.mock.calls.map(([{ data }]) => data)
    expect(day(created[0].expenseDate)).toBe('2025-02-28')
    expect(day(created[1].expenseDate)).toBe('2026-02-28')
    expect(created[0].recurringExpenseLink.create.anchorDay).toBe(29)
  })
})

describe('updateExpense', () => {
  const existingExpense = {
    id: 'expense-1',
    groupId: 'group-1',
    title: 'Rent',
    expenseDate: new Date(Date.UTC(2025, 0, 15)),
    recurrenceRule: 'MONTHLY',
    paidFor: [{ expenseId: 'expense-1', participantId: 'participant-1' }],
    documents: [],
    recurringExpenseLink: {
      id: 'link-1',
      nextExpenseCreatedAt: null,
      nextExpenseDate: new Date(Date.UTC(2025, 1, 15)),
      anchorDay: 15,
    },
  }

  const formValues = (
    overrides: Partial<ExpenseFormValues>,
  ): ExpenseFormValues =>
    ({
      expenseDate: existingExpense.expenseDate,
      title: 'Rent',
      category: 0,
      amount: 1000,
      paidBy: 'participant-1',
      paidFor: [{ participant: 'participant-1', shares: 1 }],
      splitMode: 'EVENLY',
      isReimbursement: false,
      documents: [],
      recurrenceRule: 'MONTHLY',
      ...overrides,
    }) as ExpenseFormValues

  async function linkUpdate(values: ExpenseFormValues) {
    jest.mocked(prisma.group.findUnique).mockResolvedValue({
      id: 'group-1',
      participants: [{ id: 'participant-1' }],
    } as never)
    jest
      .mocked(prisma.expense.findUnique)
      .mockResolvedValue(existingExpense as never)
    await updateExpense('group-1', 'expense-1', values)
    return jest.mocked(prisma.expense.update).mock.calls[0][0].data
      .recurringExpenseLink
  }

  beforeEach(() => jest.clearAllMocks())

  it('reschedules the next occurrence from the new expense date', async () => {
    const link = await linkUpdate(
      formValues({ expenseDate: new Date(Date.UTC(2025, 0, 31)) }),
    )

    expect(link).toEqual({
      update: {
        nextExpenseDate: new Date(Date.UTC(2025, 1, 28)),
        anchorDay: 31,
      },
      delete: false,
    })
  })

  it('leaves the link alone when neither the date nor the rule changes', async () => {
    const link = await linkUpdate(formValues({ title: 'New rent' }))

    expect(link).toEqual({ delete: false })
  })

  it('only deletes the link when the rule is switched to NONE', async () => {
    const link = await linkUpdate(
      formValues({
        recurrenceRule: 'NONE',
        expenseDate: new Date(Date.UTC(2025, 0, 31)),
      }),
    )

    expect(link).toEqual({ delete: true })
  })

  it('schedules the next occurrence a year later when switching to yearly', async () => {
    const link = await linkUpdate(formValues({ recurrenceRule: 'YEARLY' }))

    expect(link?.update).toEqual({
      nextExpenseDate: new Date(Date.UTC(2026, 0, 15)),
      anchorDay: 15,
    })
  })

  it('clears the anchor day when switching to weekly', async () => {
    const link = await linkUpdate(formValues({ recurrenceRule: 'WEEKLY' }))

    expect(link?.update).toEqual({
      nextExpenseDate: new Date(Date.UTC(2025, 0, 22)),
      anchorDay: null,
    })
  })
})

describe('F1 Close a group: expense changes in closed and open groups', () => {
  const closedGroup = {
    id: 'group-1',
    closedAt: new Date('2026-12-01T10:00:00Z'),
    participants: [{ id: 'participant-1' }],
  }
  const openGroup = { ...closedGroup, closedAt: null }

  const values = {
    expenseDate: new Date(Date.UTC(2026, 11, 1)),
    title: 'Dinner',
    category: 0,
    amount: 6000,
    paidBy: 'participant-1',
    paidFor: [{ participant: 'participant-1', shares: 1 }],
    splitMode: 'EVENLY',
    isReimbursement: false,
    documents: [],
    recurrenceRule: 'NONE',
  } as unknown as ExpenseFormValues

  const existingExpense = {
    id: 'expense-1',
    groupId: 'group-1',
    title: 'Dinner',
    recurrenceRule: 'NONE',
    expenseDate: values.expenseDate,
    paidFor: [],
    documents: [],
    recurringExpenseLink: null,
  }

  function expectNoWrites() {
    expect(prisma.activity.create).not.toHaveBeenCalled()
    expect(prisma.expense.create).not.toHaveBeenCalled()
    expect(prisma.expense.update).not.toHaveBeenCalled()
    expect(prisma.expense.delete).not.toHaveBeenCalled()
  }

  beforeEach(() => {
    jest.clearAllMocks()
    jest
      .mocked(prisma.expense.findUnique)
      .mockResolvedValue(existingExpense as never)
  })

  it('FR-02: createExpense in a closed group throws GroupClosedError and writes nothing', async () => {
    jest.mocked(prisma.group.findUnique).mockResolvedValue(closedGroup as never)

    await expect(createExpense(values, 'group-1')).rejects.toThrow(
      GroupClosedError,
    )
    expectNoWrites()
  })

  it('FR-03a: updateExpense in a closed group throws GroupClosedError and writes nothing', async () => {
    jest.mocked(prisma.group.findUnique).mockResolvedValue(closedGroup as never)

    await expect(updateExpense('group-1', 'expense-1', values)).rejects.toThrow(
      GroupClosedError,
    )
    expectNoWrites()
  })

  it('FR-03b: deleteExpense in a closed group throws GroupClosedError and deletes nothing', async () => {
    jest.mocked(prisma.group.findUnique).mockResolvedValue(closedGroup as never)

    await expect(deleteExpense('group-1', 'expense-1')).rejects.toThrow(
      GroupClosedError,
    )
    expectNoWrites()
  })

  it('NFR-01: createExpense in an open group still logs the activity and creates the expense', async () => {
    jest.mocked(prisma.group.findUnique).mockResolvedValue(openGroup as never)
    jest
      .mocked(prisma.expense.create)
      .mockResolvedValue({ id: 'new-expense' } as never)

    await createExpense(values, 'group-1', undefined, 'new-expense')

    expect(prisma.activity.create).toHaveBeenCalledTimes(1)
    expect(prisma.expense.create).toHaveBeenCalledTimes(1)
  })

  it('NFR-01: deleteExpense in an open group still deletes the expense', async () => {
    jest.mocked(prisma.group.findUnique).mockResolvedValue(openGroup as never)

    await deleteExpense('group-1', 'expense-1')

    expect(prisma.activity.create).toHaveBeenCalledTimes(1)
    expect(prisma.expense.delete).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'expense-1' } }),
    )
  })
})

describe('F1 Close a group: setGroupClosed', () => {
  beforeEach(() => jest.clearAllMocks())

  it('FR-01: closing updates only an open group and sets closedAt to now', async () => {
    jest.mocked(prisma.group.updateMany).mockResolvedValue({ count: 1 })

    await setGroupClosed('group-1', true)

    const { where, data } = jest.mocked(prisma.group.updateMany).mock
      .calls[0][0]!
    expect(where).toEqual({ id: 'group-1', closedAt: null })
    expect(data!.closedAt).toBeInstanceOf(Date)
    expect(prisma.group.findUnique).not.toHaveBeenCalled()
  })

  it('FR-05: closing an already closed group is a no-op that keeps the first closedAt', async () => {
    jest.mocked(prisma.group.updateMany).mockResolvedValue({ count: 0 })
    jest
      .mocked(prisma.group.findUnique)
      .mockResolvedValue({ id: 'group-1' } as never)

    await expect(setGroupClosed('group-1', true)).resolves.toBeUndefined()
    // The single conditional update matched nothing, so closedAt is untouched.
    expect(prisma.group.updateMany).toHaveBeenCalledTimes(1)
  })

  it('FR-04: reopening clears closedAt', async () => {
    jest.mocked(prisma.group.updateMany).mockResolvedValue({ count: 1 })

    await setGroupClosed('group-1', false)

    expect(prisma.group.updateMany).toHaveBeenCalledWith({
      where: { id: 'group-1' },
      data: { closedAt: null },
    })
  })

  it.each([true, false])(
    'FR-05: an unknown group (closed=%p) throws GroupNotFoundError',
    async (closed) => {
      jest.mocked(prisma.group.updateMany).mockResolvedValue({ count: 0 })
      jest.mocked(prisma.group.findUnique).mockResolvedValue(null)

      await expect(setGroupClosed('missing', closed)).rejects.toThrow(
        GroupNotFoundError,
      )
    },
  )
})
