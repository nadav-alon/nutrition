import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import {
  authClient,
  householdExists,
  isHouseholdMember,
  type AuthUser,
  type FirebaseClient,
} from 'data-platform/client'
import { TopAppBar } from 'household-ui/shell/TopAppBar.tsx'
import { Button } from 'household-ui/ui/Button.tsx'
import { CentredCard } from 'household-ui/ui/CentredCard.tsx'
import { MemberContext, SignOutButton } from './account.tsx'
import { catalogueUrl } from '../catalogue-url.ts'
import { APP_NAME } from '../app-name.ts'

export type AuthGateProps = {
  client: FirebaseClient
  children: ComponentChildren
}

type GateState =
  | { status: 'checking' }
  | { status: 'signed-out' }
  | { status: 'unclaimed'; user: AuthUser }
  | { status: 'non-member'; user: AuthUser }
  | { status: 'unreachable'; user: AuthUser }
  | { status: 'member'; user: AuthUser }

/**
 * Gates `children` behind Google sign-in and Household membership. This app never claims a
 * Household nor joins one: it sends a user who can't get in to the Catalogue.
 */
export function AuthGate({ client, children }: AuthGateProps) {
  const [state, setState] = useState<GateState>({ status: 'checking' })
  const auth = useMemo(() => authClient(client.app), [client])
  const signOut = useCallback(() => void auth.signOut(), [auth])
  /** Bumped on every lookup, sign-out and unmount, so only the latest lookup may set state. */
  const generation = useRef(0)

  const resolveMembership = useCallback(
    async (user: AuthUser) => {
      const lookupGeneration = ++generation.current
      const setIfCurrent = (next: GateState) => {
        if (lookupGeneration === generation.current) setState(next)
      }
      try {
        if (!(await householdExists(client.db))) return setIfCurrent({ status: 'unclaimed', user })
        const member = await isHouseholdMember(client.db, user.uid)
        setIfCurrent(member ? { status: 'member', user } : { status: 'non-member', user })
      } catch {
        setIfCurrent({ status: 'unreachable', user })
      }
    },
    [client],
  )

  useEffect(() => {
    const unwatch = auth.onAuthChange((user) => {
      if (user === null) {
        generation.current++
        setState({ status: 'signed-out' })
        return
      }
      void resolveMembership(user)
    })
    return () => {
      generation.current++
      unwatch()
    }
  }, [auth, resolveMembership])

  switch (state.status) {
    case 'checking':
      return null

    case 'signed-out':
      return (
        <TopAppBar title="Sign in">
          <main class="screen sign-in">
            <p class="sign-in__name">{APP_NAME}</p>
            <p>Log what you eat against your daily Targets.</p>
            <Button variant="filled" onClick={() => void auth.signIn()}>
              Sign in with Google
            </Button>
          </main>
        </TopAppBar>
      )

    case 'unclaimed':
      return (
        <CentredCard appName={APP_NAME} title="Household not claimed">
          <p>No one has claimed this Household yet. Claim it through the Catalogue.</p>
          <CatalogueLink />
          <SignOutButton onClick={signOut} />
        </CentredCard>
      )

    case 'non-member':
      return (
        <CentredCard appName={APP_NAME} title="Not a Member">
          <p>Signed in as {state.user.email}, who is not a Member of this Household.</p>
          <p>Join through the Catalogue, then come back.</p>
          <CatalogueLink />
          <SignOutButton onClick={signOut} />
        </CentredCard>
      )

    case 'unreachable':
      return (
        <CentredCard appName={APP_NAME} title="Couldn't reach your Household">
          <p>Check your connection and try again.</p>
          <Button
            variant="filled"
            onClick={() => {
              setState({ status: 'checking' })
              void resolveMembership(state.user)
            }}
          >
            Retry
          </Button>
          <SignOutButton onClick={signOut} />
        </CentredCard>
      )

    case 'member':
      return (
        <MemberContext.Provider value={{ uid: state.user.uid, email: state.user.email, signOut }}>
          {children}
        </MemberContext.Provider>
      )
  }
}

function CatalogueLink() {
  return (
    <a href={catalogueUrl()} class="ui-button ui-button--filled">
      Open the Catalogue
    </a>
  )
}
