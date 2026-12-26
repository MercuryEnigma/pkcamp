import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ModeIcon } from '../../hub/ModeIcon'
import type { LabMode } from '../../routing'
import type { OpenLabMode } from './LabMenu'
import './pc.css'

/** One casing, inset screen and footer for the Lab workspaces. */
export function LabScreen({
  children,
  action,
  current,
  onOpen,
}: {
  children: ReactNode
  action?: ReactNode
  /** The screen showing, so its footer link reads as the current page. */
  current?: LabMode
  onOpen: OpenLabMode
}) {
  const { t } = useTranslation('lab')
  return (
    <div className="pc">
      <div className="pc-screen">{children}</div>
      <footer className="pc-footer">
        {action}
        <span className="pc-footer-strip" aria-hidden="true" />
        <button
          type="button"
          aria-current={current === 'tools' ? 'page' : undefined}
          onClick={() => onOpen('tools')}
        >
          <ModeIcon mode="tools" />
          {t('tools.researchTools')}
        </button>
        <button
          type="button"
          aria-current={current === 'news' ? 'page' : undefined}
          onClick={() => onOpen('news')}
        >
          <ModeIcon mode="news" />
          {t('tools.patchNotes')}
        </button>
      </footer>
    </div>
  )
}
