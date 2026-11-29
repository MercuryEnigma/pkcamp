import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import type { SpriteRequest, SpriteResolver } from '../../services/sprites'
import { resolveSpriteDisplay, spriteDisplayImageSrc } from './spriteDisplay'
import './spriteSourcePreview.css'

// Each request showcases a different feature of the sprite resource.
const getSpriteShowcase = (
  t: TFunction<'settings'>
): ReadonlyArray<{
  key: string
  label: string
  request: SpriteRequest
}> => [
  {
    key: 'bulbasaur',
    label: t('SettingsSections.bulbasaur'),
    request: {
      nationalDex: 1,
      displayName: t('SettingsSections.bulbasaur'),
    },
  },
  {
    key: 'bulbasaur-shiny',
    label: t('SettingsSections.bulbasaurShiny'),
    request: {
      nationalDex: 1,
      displayName: t('SettingsSections.bulbasaur'),
      shiny: true,
    },
  },
  {
    key: 'venusaur-f',
    label: t('SettingsSections.venusaur'),
    request: {
      nationalDex: 3,
      displayName: t('SettingsSections.venusaur2'),
      gender: 'female',
    },
  },
  {
    key: 'venusaur-m',
    label: t('SettingsSections.venusaur3'),
    request: {
      nationalDex: 3,
      displayName: t('SettingsSections.venusaur2'),
      gender: 'male',
    },
  },
  {
    key: 'deoxys-defense',
    label: t('SettingsSections.deoxysDefense'),
    request: {
      nationalDex: 386,
      displayName: t('SettingsSections.deoxys'),
      formId: 'deoxys-defense',
    },
  },
]

export function SpriteSourcePreview({
  resolver,
}: {
  resolver: SpriteResolver
}) {
  const { t } = useTranslation('settings')

  return (
    <div className="camp-sprite-preview-row">
      {getSpriteShowcase(t).map(({ key, label, request }) => {
        const display = resolveSpriteDisplay(resolver, request)
        return (
          <div className="camp-sprite-preview-item" key={key}>
            <img
              className="camp-sprite-preview-img"
              src={spriteDisplayImageSrc(display)}
              alt={display.label}
              loading="lazy"
              title={display.label}
            />
            <span className="camp-sprite-preview-label">{label}</span>
          </div>
        )
      })}
    </div>
  )
}
