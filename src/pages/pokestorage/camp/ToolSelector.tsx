import { modeLabel } from '../../hub/modeLabel'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ModeIcon } from '../../hub/ModeIcon'
import '../toolSelector.css'

export type StorageTool = 'view' | 'moveOne' | 'groupMove'

/** Exactly one storage tool is active, and it applies to both grids. */
export function ToolSelector({
  value,
  moreActive,
  onChange,
  disabled,
  children,
}: {
  children: ReactNode
  value: StorageTool | null
  moreActive?: boolean
  onChange: (tool: StorageTool) => void
  /** Tools that cannot be used right now, e.g. while the party is open. */
  disabled?: readonly StorageTool[]
}) {
  const { t } = useTranslation(['camp', 'common'] as const)

  return (
    <div
      className="tool-selector"
      data-active={moreActive ? 'more' : undefined}
      role="group"
      aria-label={t('ToolSelector.storageTool')}
    >
      {(['view', 'moveOne', 'groupMove'] as const).map((tool) => (
        <button
          key={tool}
          type="button"
          aria-label={modeLabel(tool)}
          aria-pressed={value === tool}
          disabled={disabled?.includes(tool)}
          onClick={() => onChange(tool)}
        >
          <ModeIcon mode={tool} />
        </button>
      ))}
      {children}
    </div>
  )
}
