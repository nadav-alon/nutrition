import { registerSW } from 'virtual:pwa-register'
import { render } from 'preact'
import 'household-ui/ui/tokens.css'
import 'household-ui/ui/base.css'
import './theme.css'
import './screens.css'
import { UpdateNotice } from 'household-ui/ui/UpdateNotice.tsx'
import { startUpdateWatch } from 'household-ui/ui/updates.ts'
import { Root } from './Root.tsx'

render(
  <>
    <UpdateNotice />
    <Root />
  </>,
  document.getElementById('app')!,
)

startUpdateWatch((options) => registerSW({ ...options, immediate: true }))
