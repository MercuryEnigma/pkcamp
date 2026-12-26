import { useTranslation } from 'react-i18next'
import { MoreMenu } from '../MoreMenu'

/** Search, Filter, and Sort for one storage area shown on the Camp page. */
export interface StorageToolTarget {
  /** Heading used when the menu lists more than one storage area. */
  label: string
  onSearch: () => void
  onFilter: () => void
  /** Only box storage can be sorted. */
  onSort?: () => void
}

export function StorageToolsMenu({
  targets,
}: {
  targets: readonly StorageToolTarget[]
}) {
  const { t } = useTranslation('camp')
  return (
    <MoreMenu>
      {targets.map(({ label, onSearch, onFilter, onSort }) => {
        const item = (name: string, action: () => void) => (
          <button type="button" role="menuitem" onClick={action}>
            {name}
          </button>
        )
        return (
          <div key={label} role="group" aria-label={label}>
            {targets.length > 1 && (
              <p className="camp-popover-menu-heading" aria-hidden="true">
                {label}
              </p>
            )}
            {item(t('StorageOrganize.search'), onSearch)}
            {item(t('StorageOrganize.filter'), onFilter)}
            {onSort && item(t('StorageOrganize.sort'), onSort)}
          </div>
        )
      })}
    </MoreMenu>
  )
}
