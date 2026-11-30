import { render, screen, waitFor, within } from '@testing-library/preact'
import { fireEvent } from '@testing-library/preact'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FirebaseClient } from 'data-platform/client'

const mocks = vi.hoisted(() => ({
  listener: null as null | ((user: unknown) => void),
  signIn: vi.fn(),
  signOut: vi.fn(),
  householdExists: vi.fn(),
  isHouseholdMember: vi.fn(),
}))

vi.mock('data-platform/client', () => ({
  authClient: () => ({
    onAuthChange: (listener: (user: unknown) => void) => {
      mocks.listener = listener
      return () => {}
    },
    signIn: mocks.signIn,
    signOut: mocks.signOut,
  }),
  householdExists: mocks.householdExists,
  isHouseholdMember: mocks.isHouseholdMember,
}))

import { TopAppBar } from 'household-ui/shell/TopAppBar.tsx'
import { AccountAction } from './account.tsx'
import { AuthGate } from './AuthGate.tsx'
import { APP_NAME } from '../app-name.ts'
import { cssRule, matchesWideRule } from '../test/css-rule.ts'

const client = { app: {}, db: {} } as FirebaseClient
const user = { uid: 'u1', email: 'a@example.com' }

function renderGate() {
  render(
    <AuthGate client={client}>
      <p>the app</p>
    </AuthGate>,
  )
}

beforeEach(() => {
  mocks.listener = null
  mocks.signIn.mockReset()
  mocks.signOut.mockReset()
  mocks.householdExists.mockReset().mockResolvedValue(true)
  mocks.isHouseholdMember.mockReset().mockResolvedValue(true)
})

describe('AuthGate', () => {
  it('shows a Google sign-in screen when signed out', async () => {
    renderGate()
    mocks.listener!(null)
    await screen.findByRole('button', { name: /sign in with google/i })
    expect(screen.getByText(/log what you eat/i)).toBeInTheDocument()
  })

  it('leads the signed-out screen with the app name in headline-medium, above a body-large sentence', async () => {
    renderGate()
    mocks.listener!(null)
    await screen.findByRole('button', { name: /sign in with google/i })
    const heading = screen.getByText(APP_NAME)
    const sentence = screen.getByText(/log what you eat/i)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(heading.compareDocumentPosition(sentence) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(cssRule('main.screen.sign-in .sign-in__name')).toContain('var(--md-sys-typescale-headline-medium-size)')
    const sentenceRule = cssRule('main.screen.sign-in p')
    expect(sentenceRule).toContain('color: var(--md-sys-color-on-surface-variant)')
    expect(sentenceRule).toContain('var(--md-sys-typescale-body-large-size)')
  })

  it('keeps the sign-in button centred on wide windows', async () => {
    renderGate()
    mocks.listener!(null)
    expect(matchesWideRule(await screen.findByRole('button', { name: /sign in with google/i }))).toBe(false)
  })

  it('leaves the sign-in button height to the kit', () => {
    // The kit's .ui-button::after supplies the 48px touch target (max(100%, 3rem)), so no local override is needed.
    expect(() => cssRule('main.screen.sign-in .ui-button')).toThrow(/No rule for/)
  })

  it('signs in from a household-ui filled Button', async () => {
    renderGate()
    mocks.listener!(null)
    const button = await screen.findByRole('button', { name: /sign in with google/i })
    expect(button).toHaveClass('ui-button', 'ui-button--filled')
    fireEvent.click(button)
    expect(mocks.signIn).toHaveBeenCalled()
    expect(screen.queryByText('the app')).toBeNull()
  })

  it('lets a Member through to the app', async () => {
    renderGate()
    mocks.listener!(user)
    expect(await screen.findByText('the app')).toBeInTheDocument()
  })

  it('sends a signed-in non-Member to the Catalogue to join', async () => {
    mocks.isHouseholdMember.mockResolvedValue(false)
    renderGate()
    mocks.listener!(user)
    const link = await screen.findByRole('link', { name: /catalogue/i })
    expect(link).toHaveAttribute('href', '/home-catalogue/')
    expect(screen.getByText(/join through the catalogue/i)).toBeInTheDocument()
    expect(screen.queryByText('the app')).toBeNull()
  })

  it('points the link at VITE_CATALOGUE_URL when set', async () => {
    vi.stubEnv('VITE_CATALOGUE_URL', 'http://localhost:5173/home-catalogue/')
    mocks.isHouseholdMember.mockResolvedValue(false)
    renderGate()
    mocks.listener!(user)
    expect(await screen.findByRole('link', { name: /catalogue/i })).toHaveAttribute(
      'href',
      'http://localhost:5173/home-catalogue/',
    )
    vi.unstubAllEnvs()
  })

  it('sends a signed-in user to the Catalogue to claim when the Household is unclaimed', async () => {
    mocks.householdExists.mockResolvedValue(false)
    renderGate()
    mocks.listener!(user)
    const title = await screen.findByRole('heading', { name: /not claimed/i })
    expect(screen.getByRole('main')).toContainElement(title)
    expect(screen.queryByRole('banner')).toBeNull()
    const link = screen.getByRole('link', { name: /catalogue/i })
    expect(link).toHaveAttribute('href', '/home-catalogue/')
    expect(link).toHaveClass('ui-button', 'ui-button--filled')
    expect(mocks.isHouseholdMember).not.toHaveBeenCalled()
  })

  it('offers a retry when the Household cannot be reached', async () => {
    mocks.householdExists.mockRejectedValueOnce(new Error('offline'))
    renderGate()
    mocks.listener!(user)
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(screen.getByText('the app')).toBeInTheDocument())
  })

  it('shows Retry as a household-ui filled Button', async () => {
    mocks.householdExists.mockRejectedValue(new Error('offline'))
    renderGate()
    mocks.listener!(user)
    expect(await screen.findByRole('button', { name: 'Retry' })).toHaveClass('ui-button', 'ui-button--filled')
  })
})

describe('AuthGate screens before a Household is open', () => {
  it.each([
    ['unclaimed', () => mocks.householdExists.mockResolvedValue(false), /not claimed/i],
    ['non-Member', () => mocks.isHouseholdMember.mockResolvedValue(false), /not a member/i],
    ['unreachable', () => mocks.householdExists.mockRejectedValue(new Error('offline')), /couldn't reach/i],
  ])('sit on a CentredCard, with no top app bar, when %s', async (_name, arrange, heading) => {
    arrange()
    renderGate()
    mocks.listener!(user)
    const title = await screen.findByRole('heading', { name: heading })
    expect(title.closest('.ui-centred-card')).not.toBeNull()
    expect(screen.queryByRole('banner')).toBeNull()
  })
})

describe('AuthGate Sign out', () => {
  it.each([
    ['unclaimed', () => mocks.householdExists.mockResolvedValue(false)],
    ['non-Member', () => mocks.isHouseholdMember.mockResolvedValue(false)],
    ['unreachable', () => mocks.householdExists.mockRejectedValue(new Error('offline'))],
  ])('is a household-ui Button when %s', async (_name, arrange) => {
    arrange()
    renderGate()
    mocks.listener!(user)
    expect(await screen.findByRole('button', { name: 'Sign out' })).toHaveClass('ui-button')
  })
})

describe('AuthGate account', () => {
  it('tells what it lets in who is signed in and how to sign out', async () => {
    render(
      <AuthGate client={client}>
        <TopAppBar title="Home">
          <AccountAction />
        </TopAppBar>
      </AuthGate>,
    )
    mocks.listener!(user)
    const account = await screen.findByRole('button', { name: 'Account' })
    expect(account).toHaveAttribute('title', 'Account and sign out')
    fireEvent.click(account)
    expect(screen.getByText('a@example.com')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(mocks.signOut).toHaveBeenCalledOnce()
    mocks.listener!(null)
    expect(await screen.findByRole('button', { name: /sign in with google/i })).toBeInTheDocument()
  })

  function renderAccount() {
    render(
      <AuthGate client={client}>
        <TopAppBar title="Home">
          <AccountAction />
        </TopAppBar>
      </AuthGate>,
    )
    mocks.listener!(user)
  }

  async function openAccountDialog() {
    renderAccount()
    fireEvent.click(await screen.findByRole('button', { name: 'Account' }))
    return screen.getByRole('dialog', { name: 'Account' }) as HTMLDialogElement
  }

  it('is a basic dialog whose Close and Sign out are end-aligned text buttons, with no Close icon', async () => {
    const dialog = await openAccountDialog()
    expect(dialog).not.toHaveClass('ui-dialog--full-screen')
    const actions = dialog.querySelector('.ui-dialog-actions__main')!
    const buttons = within(dialog).getAllByRole('button')
    expect(buttons.map((button) => button.textContent)).toEqual(['Close', 'Sign out'])
    for (const button of buttons) {
      expect(button).toHaveClass('ui-button--text')
      expect(actions.contains(button)).toBe(true)
    }
    fireEvent.click(buttons[0]!)
    expect(dialog.open).toBe(false)
    expect(mocks.signOut).not.toHaveBeenCalled()
  })

  it('is not full screen at 412px', async () => {
    const original = window.matchMedia
    // Every media query matches, so the compact (<=412px) viewport query does too.
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      onchange: null,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
    try {
      const dialog = await openAccountDialog()
      expect(dialog).not.toHaveClass('ui-dialog--full-screen')
    } finally {
      window.matchMedia = original
    }
  })

  it.each([
    ['Escape', (dialog: HTMLDialogElement) => fireEvent(dialog, new Event('cancel', { cancelable: true }))],
    [
      'a scrim tap',
      (dialog: HTMLDialogElement) => {
        // jsdom has no layout, so every point is outside the zero-sized box: a press and release on the dialog element itself is the scrim.
        fireEvent.mouseDown(dialog, { clientX: 1, clientY: 1 })
        fireEvent.click(dialog, { clientX: 1, clientY: 1 })
      },
    ],
    ['browser Back', () => fireEvent(window, new PopStateEvent('popstate'))],
  ])('is dismissed by %s without signing out', async (_name, dismiss) => {
    const dialog = await openAccountDialog()
    expect(dialog.open).toBe(true)
    // Back is only heard once the dialog has pushed its history entry.
    await waitFor(() => {
      dismiss(dialog)
      expect(dialog.open).toBe(false)
    })
    expect(mocks.signOut).not.toHaveBeenCalled()
  })
})
