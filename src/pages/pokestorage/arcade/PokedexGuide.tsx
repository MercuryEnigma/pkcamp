import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Gen3GameId } from '../../../services/saveLibrary'
import { getSpecies, guide, searchSpecies } from '../../../services/guide'
import { useGuide } from '../../context/useGuide'
import {
  SpeciesDataPanel,
  SpeciesDataView,
  SpeciesHero,
} from '../guide/SpeciesData'
import { DexTile } from '../guide/DexTile'
import { resolveSpriteDisplay } from '../spriteDisplay'
import { useSpriteResolver } from '../useStorage'
import './pokedexGuide.css'

export function PokedexGuide({
  gameId,
  onClose,
}: {
  gameId: Gen3GameId | null
  onClose: () => void
}) {
  const { t } = useTranslation([
    'arcade',
    'pokedex',
    'common',
    'collections',
  ] as const)
  const reference = useGuide()
  const dialog = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<number | null>(null)
  const [lastPick, setLastPick] = useState<number | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const scroll = useRef(0)
  const resolver = useSpriteResolver()

  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.show()
    return () => {
      element?.close()
    }
  }, [])

  const dataset = reference.gameId === gameId ? reference.dataset : null
  const status = reference.gameId === gameId ? reference.status : 'loading'
  const filtered = useMemo(() => {
    if (!dataset) return []
    const term = query.trim()
    // A printed number like #025 identifies one tile. Bare digits still
    // support partial matches, as in the original guide.
    if (/^(#|0)\d+$/.test(term)) {
      const match = getSpecies(dataset, Number(term.replace('#', '')))
      return match ? [match] : []
    }
    return searchSpecies(dataset, term)
  }, [dataset, query])
  const species =
    dataset && selected !== null ? getSpecies(dataset, selected) : undefined

  const inEntry = Boolean(species)
  useLayoutEffect(() => {
    if (inEntry) back.current?.focus()
    else if (list.current && lastPick !== null) {
      list.current.scrollTop = scroll.current
      list.current
        .querySelector<HTMLButtonElement>('[aria-pressed="true"]')
        ?.focus({ preventScroll: true })
    }
  }, [inEntry, lastPick])

  return (
    <dialog
      ref={dialog}
      className="pokedex-guide"
      aria-labelledby="pokedex-guide-title"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault()
          if (inEntry) setSelected(null)
          else onClose()
        }
      }}
    >
      <header className="pokedex-guide-header">
        {species && (
          <button ref={back} type="button" onClick={() => setSelected(null)}>
            ‹ {t('collections:CollectionView.pokeDex')}
          </button>
        )}
        <h2 id="pokedex-guide-title">
          {species
            ? `#${String(species.nationalDexNumber).padStart(3, '0')} ${species.name}`
            : t('actions.pokedexGuide')}
        </h2>
        {!species && dataset && (
          <span aria-live="polite">
            {filtered.length} / {Object.keys(dataset.species).length}
          </span>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label={t('ArcadePlayer.closeGuide')}
        >
          ×
        </button>
      </header>
      {status === 'unsupported' && (
        <p role="status">{t('pokedex:status.unsupported')}</p>
      )}
      {(status === 'idle' || status === 'unavailable') && (
        <p role="status">{t('pokedex:status.missingRom')}</p>
      )}
      {status === 'error' && (
        <div role="status">
          <p>{t('pokedex:status.loadFailed')}</p>
          <button type="button" onClick={() => void guide.refresh()}>
            {t('common:actions.retry')}
          </button>
        </div>
      )}
      {!dataset && status === 'loading' && (
        <p role="status">{t('pokedex:status.loading')}</p>
      )}
      {dataset &&
        (species ? (
          <SpeciesDataView>
            <SpeciesHero
              display={resolveSpriteDisplay(resolver, {
                nationalDex: species.nationalDexNumber,
                displayName: species.name,
              })}
              label={t('pokedex:species')}
            />
            <SpeciesDataPanel
              species={species}
              dataset={dataset}
              title={dataset.game.title}
              onSelectSpecies={setSelected}
            />
          </SpeciesDataView>
        ) : (
          <>
            <input
              type="search"
              aria-label={t('common:searchPokemon')}
              placeholder={t('common:searchPokemon')}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                if (list.current) list.current.scrollTop = 0
              }}
            />
            <ul
              className="pc-grid"
              ref={list}
              aria-label={t('collections:CollectionGrid.entries')}
            >
              {filtered.map(({ nationalDexNumber: dex, name }) => (
                <DexTile
                  key={dex}
                  dex={dex}
                  name={name}
                  display={resolveSpriteDisplay(resolver, {
                    nationalDex: dex,
                    displayName: name,
                  })}
                  selected={lastPick === dex}
                  onSelect={() => {
                    scroll.current = list.current?.scrollTop ?? 0
                    setLastPick(dex)
                    setSelected(dex)
                  }}
                />
              ))}
              {!filtered.length && (
                <li role="status">
                  {t('collections:CollectionGrid.noEntriesMatch')}
                </li>
              )}
            </ul>
          </>
        ))}
    </dialog>
  )
}
