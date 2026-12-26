import { i18n } from '../../services/i18n'

import type { Mode } from './ModeIcon'

export function modeLabel(mode: Mode) {
  switch (mode) {
    case 'home':
      return i18n.t('common:storage.collections')
    case 'grid':
      return i18n.t('collections:CollectionView.pokeDex')
    case 'filters':
      return i18n.t('collections:CollectionView.filter', { value1: '' })
    case 'settings':
      return i18n.t('common:actions.settings')
    case 'view':
      return i18n.t('camp:ToolSelector.view')
    case 'moveOne':
      return i18n.t('common:actions.move')
    case 'groupMove':
      return i18n.t('camp:ToolSelector.moveAGroup')
    case 'trade':
      return i18n.t('camp:CampPage.trade')
    case 'adventure':
      return i18n.t('arcade:adventures.adventure')
    case 'play':
      return i18n.t('arcade:adventures.play')
    case 'tv':
      return i18n.t('arcade:tvMode.title')
    case 'transporter':
      return i18n.t('lab:tools.transporter')
    case 'tools':
      return i18n.t('lab:tools.researchTools')
    case 'news':
      return i18n.t('lab:tools.patchNotes')
    case 'sort':
      return i18n.t('camp:StorageOrganize.sort')
    case 'search':
      return i18n.t('camp:StorageOrganize.search')
  }
}
