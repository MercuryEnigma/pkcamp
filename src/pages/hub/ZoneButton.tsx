import { useTranslation } from 'react-i18next'

export type Zone = 'camp' | 'arcade' | 'lab'

const icons = {
  camp: 'M9 3l12 17H3L15 3M8 20l4-7 4 7',
  arcade:
    'M8 6h8c3 0 4 2 5 6l1 5c0 3-3 4-5 1l-2-3H9l-2 3c-2 3-5 2-5-1l1-5c1-4 2-6 5-6ZM6 11h4M8 9v4M15 12h.1M18 10h.1',
  lab: 'M9 3h6M10 3v6L4 19q-1 2 2 2h12q3 0 2-2L14 9V3M8 13h8',
}

/** A zone's line icon, drawn in the surrounding text color. */
export function ZoneIcon({ zone }: { zone: Zone }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d={icons[zone]}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function ZoneButton({
  zone,
  onOpenMap,
}: {
  zone: Zone
  onOpenMap: () => void
}) {
  const { t } = useTranslation(['hub', 'common'] as const)
  const label = t('WorldMap.openMap', { zone: t(`common:storage.${zone}`) })
  return (
    <button
      type="button"
      className="camp-dropbox-badge site-zone-button"
      data-zone={zone}
      aria-label={label}
      title={label}
      onClick={onOpenMap}
    >
      <ZoneIcon zone={zone} />
    </button>
  )
}
