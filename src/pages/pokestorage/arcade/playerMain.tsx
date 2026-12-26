import '../../../index.css'
import { i18n } from '../../../services/i18n'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { enableIsolation } from './enableIsolation'
import { resolveRoute } from '../../routing'

const syncTitle = () => {
  document.title = i18n.t('common:document.arcadeTitle')
}
i18n.on('languageChanged', syncTitle)
syncTitle()

const resolved = resolveRoute(window.location)
if (resolved.kind === 'redirect') {
  window.location.replace(resolved.href)
} else if (resolved.route.page !== 'arcade') {
  window.location.replace(import.meta.env.BASE_URL)
} else {
  const route = resolved.route
  const root = document.getElementById('root')!
  const mount = (view: React.ReactNode) =>
    ReactDOM.createRoot(root).render(
      <React.StrictMode>{view}</React.StrictMode>
    )
  const open = async () => {
    if (!route.run && route.mode === 'trade') {
      const { ArcadeTrade } = await import('./ArcadeTrade')
      mount(<ArcadeTrade route={route} />)
      return
    }
    if (!route.run) {
      const { ArcadePicker } = await import('./ArcadePicker')
      mount(<ArcadePicker route={route} />)
      return
    }
    if (!(await enableIsolation())) return
    const { ArcadePlayer } = await import('./ArcadePlayer')
    mount(
      <ArcadePlayer
        gameId={route.gameId}
        run={route.run}
        tv={route.mode === 'tv'}
      />
    )
  }
  void open().catch((cause) => {
    root.setAttribute('role', 'alert')
    root.textContent = i18n.t('arcade:playerMain.arcadeIsolationFailed', {
      value1: String(cause),
    })
  })
}
