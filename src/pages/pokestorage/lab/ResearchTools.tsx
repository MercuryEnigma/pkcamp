import { useTranslation } from 'react-i18next'
import type { LabMode } from '../../routing'
import type { OpenLabMode } from './LabMenu'
import { PcScreenHeader } from './PcScreenHeader'
import './researchTools.css'

const icons: Partial<Record<LabMode, string>> = {
  gifts:
    'M3 8h18v4H3zM5 12h14v9H5zM12 8v13M12 8C10 4 6 4 6 6.5S10 8 12 8c2 0 6-.5 6-1.5S14 4 12 8',
  saves: 'M5 3h14v18H5zM8 3v5h8V3M12 11v6m-3-3 3 3 3-3',
  dumps: 'M7 7h10v10H7zM10 3v4m4-4v4m-4 10v4m4-4v4M3 10h4m-4 4h4m10-4h4m-4 4h4',
}

/**
 * The GB-Link research tools, laid out like the collections: an icon, the
 * tool and what it does. Each tool leads back here.
 */
export function ResearchTools({
  title,
  hack,
  onOpen,
}: {
  title: string
  hack: boolean
  onOpen: OpenLabMode
}) {
  const { t } = useTranslation('lab')
  const tools = [
    [
      'gifts',
      t('tools.mysteryGifts'),
      t('ResearchTools.sendWonderCardsToAGbaOrTheSwitch'),
    ],
    [
      'saves',
      t('tools.cartridgeSaves'),
      t('ResearchTools.backUpAndRestoreGbaCartridgeSaves'),
    ],
    [
      'dumps',
      t('tools.romBiosDumps'),
      t('ResearchTools.downloadCartridgeRomsAndTheGbaBios'),
    ],
  ] as const
  return (
    <nav className="pc-screen-body research-tools" aria-label={title}>
      <PcScreenHeader title={title} />
      <ul className="pc-tiles">
        {tools.map(([mode, name, description]) => (
          <li key={mode}>
            <button
              className="pc-tile"
              type="button"
              disabled={hack && mode !== 'dumps'}
              onClick={() => onOpen(mode)}
            >
              <span className="research-tools-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" focusable="false">
                  <path d={icons[mode]} />
                </svg>
              </span>
              <span className="pc-tile-text">
                <strong>{name}</strong>
                <span>{description}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}
