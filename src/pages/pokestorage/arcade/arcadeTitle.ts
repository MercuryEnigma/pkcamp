import type { Adventure } from '../../../services/storage/adventureStore'

/**
 * The ROM an adventure plays: a hack's own title (the same fallbacks as the
 * adventure list), otherwise the stock game's name.
 */
export function romTitle(
  row: Pick<Adventure, 'source' | 'name'> | null | undefined,
  stock: string
) {
  if (row?.source.kind !== 'hack') return stock
  return row.source.title || row.name || row.source.slug
}

/** The marquee's title: the adventure's original trainer, then its ROM. */
export function marqueeTitle(rom: string, trainer?: string | null) {
  const name = trainer?.trim()
  return name ? `${name} · ${rom}` : rom
}
