import { createContext } from 'preact'
import type { core } from 'data-platform'
import { useContext, useState } from 'preact/hooks'
import { TopAppBarActions } from 'household-ui/shell/TopAppBar.tsx'
import { IconButton } from 'household-ui/ui/IconButton.tsx'
import AccountCircle from '~icons/material-symbols/account-circle'
import { Dialog } from 'household-ui/ui/Dialog.tsx'
import { Button } from 'household-ui/ui/Button.tsx'
import { DialogActions } from 'household-ui/ui/DialogActions.tsx'

/** The signed-in Member, and how they sign out; provided by the AuthGate to everything it lets in. */
export interface SignedInMember {
  uid: core.Uid
  email: core.Email
  signOut: () => void
}

export const MemberContext = createContext<SignedInMember | null>(null)

/**
 * The top app bar's account action: opens a dialog with the signed-in Member's email, a Close action and a Sign out action.
 * Renders nothing outside an AuthGate, where nobody is signed in.
 */
export function AccountAction() {
  const member = useContext(MemberContext)
  const [open, setOpen] = useState(false)
  if (member === null) return null
  return (
    <TopAppBarActions>
      <IconButton symbol={AccountCircle} label="Account" title="Account and sign out" onClick={() => setOpen(true)} />
      <Dialog open={open} title="Account" onClose={() => setOpen(false)}>
        <p>{member.email}</p>
        <DialogActions>
          <Button variant="text" onClick={() => setOpen(false)}>
            Close
          </Button>
          <SignOutButton variant="text" onClick={member.signOut} />
        </DialogActions>
      </Dialog>
    </TopAppBarActions>
  )
}

/** Sign out as a household-ui Button: tonal on the gate screens, where it is the way out, text in the Account dialog's actions. */
export function SignOutButton({ onClick, variant = 'tonal' }: { onClick: () => void; variant?: 'tonal' | 'text' }) {
  return (
    <Button variant={variant} onClick={onClick}>
      Sign out
    </Button>
  )
}
