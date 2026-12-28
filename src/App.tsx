import { useState } from 'react'
import { usePreload } from './pages/context/usePreload'
import { useTranslation } from 'react-i18next'
import { useBubbleTransition } from './pages/hub/useBubbleTransition'
import { LoadingScreen } from './pages/hub/LoadingScreen'

const loadSite = () => import('./Site')

export default function App() {
  const site = usePreload(loadSite)
  const Site = site.value?.default
  const transition = useBubbleTransition()
  const { t } = useTranslation('common')
  // Only a fresh visit to the front door needs Start. Keep deep links and
  // Dropbox callbacks intact. Returning to game selection stays in Site.
  const [started, setStarted] = useState(
    () => location.pathname !== import.meta.env.BASE_URL || !!location.search
  )
  // The title can paint immediately. Site prepares the menu in parallel
  // and stays mounted across Start, even if the player clicks right away.
  return (
    <>
      {!started && (
        <main className="camp-root hub-root title-screen">
          <section className="site-board">
            <h1 className="hub-start-sign">
              <span>{t('document.mainTitle')}</span>
            </h1>
            <button
              type="button"
              className="start-bubble"
              onClick={(event) => {
                transition?.begin(event.currentTarget)
                setStarted(true)
              }}
            >
              {t('actions.start')}
            </button>
          </section>
        </main>
      )}
      {Site ? (
        <Site started={started} />
      ) : (
        started && <LoadingScreen error={site.error} retry={site.retry} />
      )}
    </>
  )
}
