import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { i18n } from '../../../services/i18n'
import { useAppNavigation } from '../../context/appNavigation'
import { routeHref, type SettingsTab } from '../../routing'
import { Panel } from '../../hub/Panel'
import type { Gen3GameId } from '../../../services/saveLibrary'
import { GbLinkFirmwareSettings } from '../GbLinkFirmwareSettings'
import { useStorageProvider, useStorageOffline } from '../useStorage'
import {
  CabinBackupCard,
  CabinPicker,
  CampsitesCard,
  CampsitesStatusCard,
  DataStorageControls,
  SpriteSourcePicker,
  ThemePicker,
  BackupStatusCard,
} from '../SettingsSections'
import { useSettingsForm } from '../useSettingsForm'
import { ArcadeControlsSettings, ArcadeSkinSettings } from './ArcadeSettings'
import { AdventureSettings } from './AdventureSettings'
import { LabCollectionData } from './LabCollectionData'
import { PcScreenHeader } from './PcScreenHeader'
import { PcTabs } from './PcTabs'
import { pcTabPanel } from './pcTabPanel'
import './labSettings.css'

const getTabs = (): ReadonlyArray<{
  id: SettingsTab
  label: string
}> => [
  { id: 'backups', label: i18n.t('settings:LabSettings.backupRestore') },
  { id: 'appearance', label: i18n.t('settings:LabSettings.appearance') },
  { id: 'storage', label: i18n.t('settings:LabSettings.data') },
  { id: 'hardware', label: i18n.t('settings:LabSettings.hardware') },
  { id: 'adventures', label: i18n.t('common:storage.adventures') },
  {
    id: 'arcade-controls',
    label: i18n.t('settings:LabSettings.arcadeControls'),
  },
  { id: 'arcade-skin', label: i18n.t('settings:LabSettings.arcadeSkin') },
]

type SettingsProps = { tab: SettingsTab; gameId: Gen3GameId | null }

export function LabSettings({ tab: active, gameId }: SettingsProps) {
  const { provider } = useStorageProvider()
  const offline = useStorageOffline()
  const { navigate } = useAppNavigation()
  const { t } = useTranslation(['settings', 'arcade', 'common'] as const)

  const tabs = getTabs()
  const activeLabel = tabs.find((item) => item.id === active)?.label ?? ''
  const settingsLabel = t('common:actions.settings')

  const panelId = useId()
  const intros: Partial<Record<SettingsTab, string>> = {
    backups: t('LabSettings.manageTheSaveBackupForEachGame'),
    appearance: t('LabSettings.chooseColorsAndHowPokeMonAppear'),
    storage: t(
      'LabSettings.whereYourBackupsCampingPokeMonCollectionsAndSettingsAre'
    ),
    'arcade-controls': t('arcade:actions.rebindHint'),
  }
  const intro = intros[active]

  const choose = (tab: SettingsTab) => {
    if (tab !== active) {
      navigate(routeHref('lab', { gameId, mode: 'settings', tab }), {
        replace: true,
      })
    }
  }

  return (
    <div className="settings-page pc-screen-body">
      <PcScreenHeader title={settingsLabel}>
        <PcTabs
          label={settingsLabel}
          options={tabs.map(({ id, label }) => [id, label] as const)}
          value={active}
          onChange={choose}
          panelId={panelId}
        />
      </PcScreenHeader>
      <Panel
        className="lab-settings-workstation"
        resetScrollOn={active}
        label={activeLabel}
        {...pcTabPanel(panelId, active)}
      >
        {intro && <p className="pc-screen-intro">{intro}</p>}

        {(active === 'backups' ||
          active === 'appearance' ||
          active === 'storage') && (
          <SettingsFormPanel
            key={`${active}:${provider.id}:${gameId ?? ''}`}
            active={active}
            gameId={gameId}
          />
        )}
        {active === 'hardware' && (
          <div className="lab-settings-hardware">
            <GbLinkFirmwareSettings />
          </div>
        )}
        {active === 'adventures' && <AdventureSettings current={gameId} />}
        {active === 'arcade-controls' && <ArcadeControlsSettings />}
        {active === 'arcade-skin' && <ArcadeSkinSettings />}

        {offline &&
          active !== 'hardware' &&
          active !== 'arcade-controls' &&
          active !== 'arcade-skin' && (
            <p className="camp-status">
              {t('LabSettings.dropboxIsUnreachableYourDataIsReadOnlyUntilIt')}
            </p>
          )}
      </Panel>
    </div>
  )
}

/** Only tabs that edit stored settings need a draft or a save guard. */
function SettingsFormPanel({
  active,
  gameId,
}: {
  active: 'backups' | 'appearance' | 'storage'
  gameId: Gen3GameId | null
}) {
  const { t } = useTranslation('settings')
  const form = useSettingsForm({
    includeBackups: active === 'backups',
    initialCabin: gameId ?? undefined,
    savedMessage: t('LabSettings.settingsSaved'),
  })
  const { selectedCabin, offline, message } = form
  return (
    <>
      {active === 'backups' && (
        <div className="lab-settings-backup">
          <div className="lab-settings-module lab-settings-cabin">
            <CabinPicker form={form} />
          </div>
          {selectedCabin === 'campsites' ? (
            <>
              <CampsitesStatusCard form={form} />
              <CampsitesCard form={form} />
            </>
          ) : (
            <>
              <BackupStatusCard form={form} gameId={selectedCabin} />
              <CabinBackupCard form={form} gameId={selectedCabin} />
            </>
          )}
        </div>
      )}

      {active === 'appearance' && (
        <div className="lab-settings-appearance">
          <ThemePicker form={form} />
          <SpriteSourcePicker form={form} />
        </div>
      )}

      {active === 'storage' && (
        <div className="lab-settings-data">
          <DataStorageControls form={form} />
          <LabCollectionData offline={offline} />
        </div>
      )}

      {message && active !== 'backups' && (
        <p className="camp-status">{message}</p>
      )}
    </>
  )
}
