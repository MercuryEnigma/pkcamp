import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import type { BoxNode, SaveSlot } from '../../../services/pkhex'
import type { Gen3GameId } from '../../../services/saveLibrary'
import type { SpriteResolver } from '../../../services/sprites'
import { useCollectionView } from '../useCollectionEdits'
import { FAVORITES_ID } from '../lab/builtInCollections'
import {
  memberEntry,
  pokemonIdentity,
} from '../../../services/collections/identity'
import { Panel } from '../../hub/Panel'
import { PokemonSlotIcon, type SlotSelection } from '../PokemonSlotIcon'
import { GRID_SIZE } from './groupMove'
import { StorageBoxPreviews } from './StorageBoxPreviews'

/**
 * One box, the party or a Camp Site: a rounded panel with its name in a pill
 * between arrows, over a 6 × 5 grid that scales to the space it is given.
 */
export function StorageGrid({
  label,
  title,
  source,
  gameId,
  slots = [],
  resolver,
  selection = () => false,
  onPrevious,
  onNext,
  onSlot,
  boxNavigation,
  boxSelection,
  toolbar,
  matches,
}: {
  /** Accessible name of the panel, e.g. "Save" or "Camp Site". */
  label: string
  /** The pill: "Box 1", "Party", "Camp 1". */
  title: string
  /** A visual cue for the save cartridge or the Camp Sites. */
  source: 'save' | 'camp'
  gameId?: Gen3GameId | null
  slots?: readonly SaveSlot[]
  resolver: SpriteResolver
  selection?: (slot: number) => SlotSelection
  onPrevious?: () => void
  onNext?: () => void
  onSlot?: (slot: number) => void
  toolbar?: ReactNode
  matches?: (pokemon: NonNullable<SaveSlot>) => boolean
  boxNavigation?: {
    boxes: readonly BoxNode[]
    current: number
    matchCounts?: readonly number[]
    onSelect: (box: number) => void
  }
  boxSelection?: {
    boxes: readonly BoxNode[]
    selected: ReadonlySet<number>
    onSelect: (box: number) => void
  }
}) {
  const { t } = useTranslation(['camp', 'common'] as const)
  const favorites = useCollectionView().definitions.find(
    (d) => d.id === FAVORITES_ID
  )
  function favorite(slot: SaveSlot) {
    const identity = slot && pokemonIdentity(slot)
    return !!(
      favorites &&
      identity &&
      memberEntry(favorites, identity) !== undefined
    )
  }
  const [showBoxes, setShowBoxes] = useState(false)
  const gridId = useId()
  const titleButton = useRef<HTMLButtonElement>(null)
  const currentBoxButton = useRef<HTMLButtonElement>(null)
  const overview = showBoxes ? boxNavigation : undefined
  const overviewOpen = Boolean(overview)
  const boxPreviews = boxSelection ?? overview

  useLayoutEffect(() => {
    if (overviewOpen) currentBoxButton.current?.focus()
  }, [overviewOpen])

  const closeOverview = () => {
    setShowBoxes(false)
    titleButton.current?.focus()
  }

  return (
    <Panel
      label={label}
      className={
        boxSelection
          ? 'storage-grid storage-grid--box-selection'
          : 'storage-grid'
      }
    >
      <div className="storage-grid-nav">
        <button
          type="button"
          aria-label={t('common:storage.previous', { label: label })}
          disabled={Boolean(boxPreviews) || !onPrevious}
          onClick={onPrevious}
        >
          <span aria-hidden="true">◀</span>
        </button>
        <span
          className="storage-grid-source"
          data-game={source === 'save' ? gameId : undefined}
          aria-hidden="true"
        >
          {source === 'save' ? (
            <span className="storage-grid-cartridge-icon" />
          ) : (
            <span className="storage-grid-tent-icon" />
          )}
        </span>
        <h2 className="storage-grid-pill">
          {boxNavigation ? (
            <button
              ref={titleButton}
              type="button"
              aria-label={t('StorageGrid.boxOverviewToggle', { name: title })}
              aria-controls={gridId}
              aria-expanded={overviewOpen}
              onClick={() => setShowBoxes(!showBoxes)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && overview) closeOverview()
              }}
            >
              <span>{title}</span>
              <span className="storage-grid-chevron" aria-hidden="true" />
            </button>
          ) : (
            title
          )}
        </h2>
        <span className="storage-grid-counterweight" aria-hidden="true" />
        <button
          type="button"
          aria-label={t('common:storage.next', { label: label })}
          disabled={Boolean(boxPreviews) || !onNext}
          onClick={onNext}
        >
          <span aria-hidden="true">▶</span>
        </button>
      </div>
      {toolbar}
      <div className="storage-grid-body">
        <div
          className={
            boxPreviews ? 'storage-slots storage-slots--boxes' : 'storage-slots'
          }
          style={
            boxPreviews &&
            ({ '--box-count': boxPreviews.boxes.length } as CSSProperties)
          }
          id={gridId}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && overview) closeOverview()
          }}
        >
          {boxPreviews ? (
            <StorageBoxPreviews
              boxes={boxPreviews.boxes}
              current={overview?.current}
              currentRef={currentBoxButton}
              matchCounts={overview?.matchCounts}
              selected={boxSelection?.selected}
              onSelect={(index) => {
                if (index !== overview?.current) boxPreviews.onSelect(index)
                if (overview) closeOverview()
              }}
            />
          ) : (
            Array.from({ length: GRID_SIZE }, (_, index) =>
              index < slots.length ? (
                <PokemonSlotIcon
                  key={index}
                  slot={slots[index]}
                  favorite={favorite(slots[index])}
                  resolver={resolver}
                  size="100%"
                  selected={selection(index)}
                  dimmed={Boolean(
                    slots[index] && matches && !matches(slots[index]!)
                  )}
                  onClick={onSlot && (() => onSlot(index))}
                />
              ) : (
                <span key={index} className="storage-slot-unused" />
              )
            )
          )}
        </div>
      </div>
    </Panel>
  )
}
