import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ClosedGroupNotice } from './closed-group-notice'
import { useCurrentGroup } from './current-group-context'

// next-intl is ESM-only, which Jest does not transform inside node_modules.
// Look keys up in the real English messages, with `{name}` placeholders.
jest.mock('next-intl', () => ({
  useLocale: () => 'en-US',
  useTranslations: (namespace: string) => {
    const messages = require('../../../../messages/en-US.json')[namespace]
    return (key: string, values: Record<string, string> = {}) =>
      key
        .split('.')
        .reduce((node: any, part) => node[part], messages)
        .replace(/\{(\w+)\}/g, (_: string, name: string) => values[name])
  },
}))

// The tRPC client pulls in superjson (ESM-only); only the two hooks the
// component uses are needed.
const mockMutateAsync = jest.fn()
const mockInvalidate = jest.fn()
jest.mock('../../../trpc/client', () => ({
  trpc: {
    groups: {
      setClosed: { useMutation: () => ({ mutateAsync: mockMutateAsync }) },
    },
    useUtils: () => ({ groups: { invalidate: mockInvalidate } }),
  },
}))

jest.mock('../../../components/ui/use-toast', () => ({
  useToast: () => ({ toast: jest.fn() }),
}))

jest.mock('./current-group-context', () => ({ useCurrentGroup: jest.fn() }))

function renderWithGroup(closedAt: Date | null) {
  jest.mocked(useCurrentGroup).mockReturnValue({
    isLoading: false,
    groupId: 'final-demo',
    group: { id: 'final-demo', name: 'Final demo', closedAt },
  } as never)
  return render(<ClosedGroupNotice />)
}

describe('F1 ClosedGroupNotice', () => {
  beforeEach(() => jest.clearAllMocks())

  it('renders nothing for an open group', () => {
    const { container } = renderWithGroup(null)
    expect(container).toBeEmptyDOMElement()
  })

  // 10:00 UTC is still December 1 in both test timezones (LA and Auckland).
  it('FR-01: shows the Closed banner with the date and a Reopen button for a closed group', () => {
    renderWithGroup(new Date('2026-12-01T10:00:00Z'))

    expect(screen.getByText('Closed')).toBeInTheDocument()
    expect(
      screen.getByText(/This group is closed\. .*Closed on December 1, 2026\./),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Reopen group' }),
    ).toBeInTheDocument()
  })

  it('FR-04: Reopen group calls groups.setClosed with closed=false and refetches', async () => {
    mockMutateAsync.mockResolvedValue({})
    renderWithGroup(new Date('2026-12-01T10:00:00Z'))

    fireEvent.click(screen.getByRole('button', { name: 'Reopen group' }))

    await waitFor(() => expect(mockInvalidate).toHaveBeenCalled())
    expect(mockMutateAsync).toHaveBeenCalledWith({
      groupId: 'final-demo',
      closed: false,
    })
  })
})
