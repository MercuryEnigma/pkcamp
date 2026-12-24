import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Adventure } from '../../services/storage/adventureStore'
import { mostRecentlyPlayed } from './arcade/adventureRouting'
import './adventureList.css'

export function AdventureList({
  rows,
  activeId,
  game,
  actions,
}: {
  rows: Adventure[]
  activeId: string
  game: string
  actions: (row: Adventure, active: boolean) => ReactNode
}) {
  const { t, i18n } = useTranslation('arcade')
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' })
  return mostRecentlyPlayed(rows)
    .sort((a, b) => Number(b.id === activeId) - Number(a.id === activeId))
    .map((row) => {
      const trainer =
        row.save?.trainer || row.name || t('adventures.newTrainer')
      const gameTitle =
        row.source.kind === 'hack'
          ? row.source.title || row.name || row.source.slug
          : game
      const played = row.lastPlayedAt ?? row.save?.savedAt
      const active = row.id === activeId
      return (
        <div className="adventure-row" key={row.id} data-active={active}>
          <div>
            <h3>
              {trainer}
              {active && (
                <>
                  {' '}
                  <span>{t('adventures.active')}</span>
                </>
              )}
            </h3>
            <p>
              {gameTitle} ·{' '}
              {played
                ? t('adventures.lastPlayed', {
                    date: date.format(new Date(played)),
                  })
                : t('adventures.noSave')}
            </p>
          </div>
          {actions(row, active)}
        </div>
      )
    })
}
