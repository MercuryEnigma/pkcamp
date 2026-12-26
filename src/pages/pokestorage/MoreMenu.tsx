import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { PopoverMenu } from '../hub/PopoverMenu'

export function MoreMenu({ children }: { children: ReactNode }) {
  const { t } = useTranslation('common')
  return (
    <PopoverMenu
      label={t('actions.more')}
      placement="left"
      button={
        <svg viewBox="0 0 24 12" aria-hidden="true" fill="currentColor">
          <circle cx="4" cy="6" r="2.5" />
          <circle cx="12" cy="6" r="2.5" />
          <circle cx="20" cy="6" r="2.5" />
        </svg>
      }
    >
      {children}
    </PopoverMenu>
  )
}
