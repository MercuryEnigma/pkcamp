import { ModeIcon } from '../../hub/ModeIcon'
import { useTranslation } from 'react-i18next'
import type { LabMode } from '../../routing'
import '../toolSelector.css'
import './labMenu.css'

export type CollectionTab = 'home' | 'grid' | 'filters'
export type OpenLabMode = (mode: LabMode) => void

const BUBBLES = ['home', 'grid', 'filters', 'settings', 'transporter'] as const

/**
 * The Lab's mode bubbles: the three collection screens, Settings and
 * Transporter GB. The other GB-Link tools live under Research Tools, in the
 * PC's footer.
 */
export function LabMenu({
  active,
  unavailable,
  filterCount = 0,
  onSelect,
  onOpen,
}: {
  active: CollectionTab | 'settings' | 'transporter' | null
  unavailable?: boolean
  filterCount?: number
  onSelect: (tab: CollectionTab) => void
  onOpen: OpenLabMode
}) {
  const { t } = useTranslation(['lab', 'collections', 'common'] as const)
  const labels = {
    home: t('common:storage.collections'),
    grid: t('collections:CollectionView.pokeDex'),
    filters: t('collections:CollectionView.filter', {
      value1: filterCount
        ? t('collections:CollectionView.filterCount', { length: filterCount })
        : '',
    }),
    settings: t('common:actions.settings'),
    transporter: t('tools.transporter'),
  }
  return (
    <nav
      className="tool-selector lab-menu"
      data-active={active}
      aria-label={t('collections:CollectionView.pokeDexScreens')}
    >
      {BUBBLES.map((id) => (
        <button
          key={id}
          type="button"
          aria-label={labels[id]}
          aria-pressed={active === id}
          disabled={unavailable && id !== 'settings' && id !== 'transporter'}
          onClick={() =>
            id === 'settings' || id === 'transporter'
              ? onOpen(id)
              : onSelect(id)
          }
        >
          <ModeIcon mode={id} />
        </button>
      ))}
    </nav>
  )
}
