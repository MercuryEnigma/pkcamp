import { useBubbleTransition } from './useBubbleTransition'
import { useTranslation } from 'react-i18next'
import '../../services/themes'
import '../pokestorage/camp.css'
import './hub.css'
import './loading.css'

export function LoadingScreen({
  error,
  retry,
  back,
}: {
  error?: string | null
  retry?: () => void
  back?: () => void
}) {
  const { t } = useTranslation('common')
  const transition = useBubbleTransition()
  if (!error)
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={t('actions.loading')}
        className="pending-page"
      >
        <div ref={transition?.show} className="pending-choice" />
        <p>{t('actions.loading')}</p>
      </div>
    )

  return (
    <main className="camp-root hub-root title-screen" ref={transition?.finish}>
      <section className="site-board">
        <p role="alert" className="camp-error">
          {error}
        </p>
        <div className="load-actions">
          {back && (
            <button className="hub-primary-action" onClick={back}>
              {t('actions.back')}
            </button>
          )}
          {retry && (
            <button className="hub-primary-action" onClick={retry}>
              {t('actions.retry')}
            </button>
          )}
        </div>
      </section>
    </main>
  )
}
