import { useTranslation } from 'react-i18next'
import { availableLanguages, languageName } from '../../services/i18n/languages'
import { PopoverMenu } from './PopoverMenu'

export function LanguageMenu() {
  const { t, i18n } = useTranslation(['hub', 'common'] as const)
  const language = i18n.resolvedLanguage ?? 'en'

  return (
    <PopoverMenu
      label={t('LanguageMenu.language')}
      className="camp-dropbox-badge camp-language-button"
      focus='[aria-checked="true"]'
      button={
        <>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <g fill="none" stroke="currentColor" strokeWidth="1.6">
              <circle cx="12" cy="12" r="9" />
              <ellipse cx="12" cy="12" rx="4" ry="9" />
              <path d="M3 12h18M5 6.5h14M5 17.5h14" />
            </g>
          </svg>
          <span className="camp-language-code" aria-hidden="true">
            {language.split('-')[0].toUpperCase()}
          </span>
        </>
      }
    >
      {availableLanguages.map((code) => (
        <button
          key={code}
          type="button"
          role="menuitemradio"
          aria-checked={language === code}
          lang={code}
          onClick={() => void i18n.changeLanguage(code)}
        >
          {languageName(code)}
        </button>
      ))}
    </PopoverMenu>
  )
}
