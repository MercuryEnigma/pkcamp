import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { covers, coverStyle, selectCover, useCover } from './cover'

export function CoverPicker() {
  const { t } = useTranslation('arcade')
  const selected = useCover()
  const group = useId()
  return (
    <fieldset className="cover-picker">
      <legend>{t('SkinManager.cover')}</legend>
      <div>
        {covers.map((id) => (
          <label key={id}>
            <input
              type="radio"
              name={group}
              checked={selected === id}
              onChange={() => selectCover(id)}
            />
            <span aria-hidden="true" style={coverStyle(id)} />
            {t(`SkinManager.covers.${id}`)}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
