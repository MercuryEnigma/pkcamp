import type { Adventure } from '../../../services/storage/adventureStore'

function normalizedTrainer(name: string): string {
  return name.normalize('NFC').trim().toLowerCase()
}

export function resolveTrainer(
  rows: readonly Adventure[],
  name: string
): Adventure | undefined {
  const trainer = normalizedTrainer(name)
  const ordered = rows
    .filter((row) => row.save?.trainer)
    .sort(
      (a, b) =>
        b.save!.savedAt.localeCompare(a.save!.savedAt) ||
        b.save!.order - a.save!.order ||
        a.id.localeCompare(b.id)
    )
  const exact = ordered.find(
    (row) => normalizedTrainer(row.save!.trainer!) === trainer
  )
  return (
    exact ??
    ordered.find(
      (row) =>
        normalizedTrainer(row.save!.trainer!) === trainer.replaceAll('_', ' ')
    )
  )
}

export function mostRecentlyPlayed(rows: readonly Adventure[]): Adventure[] {
  return [...rows].sort(
    (a, b) =>
      (b.lastPlayedAt ?? b.save?.savedAt ?? '').localeCompare(
        a.lastPlayedAt ?? a.save?.savedAt ?? ''
      ) ||
      (b.save?.order ?? 0) - (a.save?.order ?? 0) ||
      a.id.localeCompare(b.id)
  )
}
