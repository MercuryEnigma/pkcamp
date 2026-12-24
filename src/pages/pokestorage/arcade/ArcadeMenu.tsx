import { useTranslation } from 'react-i18next'
import { i18n } from '../../../services/i18n'
import type { SyncState } from './arcadeSync'
import type { Bindable, KeyBindings } from './keyBindings'
import { ControllerSettings } from './ControllerSettings'
import type { DisplayMode } from './useArcadeDisplay'
import type { useArcadeGamepad } from './useArcadeGamepad'
import { KeyBindingEditor } from './KeyBindingEditor'
import { SpeedPicker } from './PlayerControls'
import { SkinManager } from './skins/delta/SkinManager'
import type { SkinLibraryState } from './skins/delta/useSkinLibrary'
import type { Speed } from './speeds'
import './arcadeMenu.css'

/**
 * Pause menu views stay mounted while inactive to preserve control state.
 */
export type MenuView = 'main' | 'buttons' | 'controller' | 'skins' | 'advanced'

const getViewTitle = (): Readonly<
  Record<Exclude<MenuView, 'main'>, string>
> => ({
  buttons: i18n.t('arcade:ArcadeMenu.controls'),
  controller: i18n.t('arcade:controller.title'),
  skins: i18n.t('arcade:ArcadeMenu.skins'),
  advanced: i18n.t('arcade:ArcadeMenu.advanced'),
})

interface ArcadeMenuProps {
  menuView: MenuView
  setMenuView(view: MenuView): void
  running: boolean
  sync: SyncState
  close(): void
  muted: boolean
  toggleMute(): void
  volume: number
  changeVolume(value: number): void
  speed: Speed
  changeSpeed(value: Speed): void
  displayMode: DisplayMode
  changeDisplayMode(mode: DisplayMode): void
  toggleTvMode(): void
  gamepad: ReturnType<typeof useArcadeGamepad>
  exitFromMenu(): void
  openGuide?(): void
  adventureName: string
  canImportSave: boolean
  bindings: KeyBindings
  capturing: Bindable | null
  captureKey(button: Bindable): void
  confirmRestart: boolean
  changeConfirmRestart(value: boolean): void
  restoreDefaultKeys(): void
  canDownload: boolean
  downloadSave(): void
  filesLocked: boolean
  chooseSave(): void
  rom: Uint8Array | null
  downloadRom(): void
  chooseRom(): void
  skinLibrary: SkinLibraryState
}

export function ArcadeMenu({
  menuView,
  setMenuView,
  running,
  sync,
  close,
  muted,
  toggleMute,
  volume,
  changeVolume,
  speed,
  changeSpeed,
  displayMode,
  changeDisplayMode,
  toggleTvMode,
  gamepad,
  exitFromMenu,
  openGuide,
  adventureName,
  canImportSave,
  bindings,
  capturing,
  captureKey,
  confirmRestart,
  changeConfirmRestart,
  restoreDefaultKeys,
  canDownload,
  downloadSave,
  filesLocked,
  chooseSave,
  rom,
  downloadRom,
  chooseRom,
  skinLibrary,
}: ArcadeMenuProps) {
  const { t } = useTranslation(['arcade', 'common'] as const)

  const subView = (view: Exclude<MenuView, 'main'>) => (
    <header className="arcade-menu-header">
      <button
        type="button"
        className="arcade-menu-back"
        onClick={() => setMenuView(view === 'controller' ? 'buttons' : 'main')}
      >
        {view === 'controller'
          ? t('controller.backToControls')
          : t('ArcadeMenu.menu')}
      </button>
      <h2 id={`arcade-menu-title-${view}`}>{getViewTitle()[view]}</h2>
    </header>
  )
  return (
    <>
      <div className="arcade-menu-view" hidden={menuView !== 'main'}>
        <header className="arcade-menu-header">
          <h2 id="arcade-menu-title-main">{adventureName}</h2>
        </header>
        {(running || sync.status === 'saving' || sync.status === 'saved') && (
          <p className="arcade-menu-save" data-status={sync.status}>
            {sync.status === 'saving'
              ? t('ArcadeMenu.savingYourGame')
              : sync.status === 'saved'
                ? t('ArcadeMenu.yourGameIsSaved')
                : t('ArcadeMenu.saveInsideTheGameBeforeYouLeave')}
          </p>
        )}
        <div className="arcade-menu-list">
          <button
            type="button"
            className="arcade-menu-item arcade-menu-item--primary"
            onClick={() => close()}
          >
            {running ? t('actions.keepPlaying') : t('ArcadeMenu.closeMenu')}
          </button>
          {openGuide && (
            <button
              type="button"
              className="arcade-menu-item"
              onClick={openGuide}
            >
              {t('actions.pokedexGuide')}
            </button>
          )}
          <div
            className="arcade-menu-setting"
            role="group"
            aria-labelledby="arcade-menu-sound"
          >
            <span id="arcade-menu-sound">{t('ArcadeMenu.sound')}</span>
            <div className="arcade-menu-sound">
              <label className="arcade-menu-check">
                <input type="checkbox" checked={muted} onChange={toggleMute} />
                {t('ArcadeMenu.mute')}
              </label>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={volume}
                aria-label={t('ArcadeMenu.volume')}
                onChange={(event) => changeVolume(Number(event.target.value))}
              />
            </div>
          </div>
          <button
            type="button"
            className="arcade-menu-item"
            aria-pressed={displayMode === 'fullscreen'}
            onClick={() => {
              close()
              changeDisplayMode(
                displayMode === 'fullscreen' ? null : 'fullscreen'
              )
            }}
          >
            {displayMode === 'fullscreen'
              ? t('ArcadeMenu.leaveFullScreen')
              : t('ArcadeMenu.fullScreen')}
          </button>
          <button
            type="button"
            className="arcade-menu-item"
            aria-pressed={displayMode === 'tv'}
            onClick={toggleTvMode}
          >
            {displayMode === 'tv' ? t('tvMode.exit') : t('tvMode.title')}
          </button>
          <div
            className="arcade-menu-setting"
            role="group"
            aria-labelledby="arcade-menu-speed"
          >
            <span id="arcade-menu-speed">{t('ArcadeMenu.speed')}</span>
            {
              <SpeedPicker
                labelId="arcade-menu-speed"
                speed={speed}
                onChange={changeSpeed}
              />
            }
          </div>
          <button
            type="button"
            className="arcade-menu-item arcade-menu-item--next"
            onClick={() => setMenuView('buttons')}
          >
            {t('ArcadeMenu.controls')}
          </button>
          <button
            type="button"
            className="arcade-menu-item arcade-menu-item--next"
            onClick={() => setMenuView('skins')}
          >
            {t('ArcadeMenu.skins')}
          </button>
          <button
            type="button"
            className="arcade-menu-item"
            onClick={exitFromMenu}
          >
            {t('actions.exitArcade')}
          </button>
        </div>
        <button
          type="button"
          className="arcade-menu-advanced"
          onClick={() => setMenuView('advanced')}
        >
          {t('ArcadeMenu.advancedOptions')}
        </button>
      </div>

      <div className="arcade-menu-view" hidden={menuView !== 'buttons'}>
        {subView('buttons')}
        <div className="arcade-menu-body">
          <button
            type="button"
            className="arcade-menu-item arcade-menu-item--next"
            onClick={() => setMenuView('controller')}
          >
            {t('controller.title')}
          </button>
          <p className="arcade-menu-note">{t('actions.rebindHint')}</p>
          <KeyBindingEditor
            bindings={bindings}
            capturing={capturing}
            captureKey={captureKey}
            confirmRestart={confirmRestart}
            changeConfirmRestart={changeConfirmRestart}
            restoreDefaultKeys={restoreDefaultKeys}
          />
        </div>
      </div>

      <div className="arcade-menu-view" hidden={menuView !== 'controller'}>
        {subView('controller')}
        <ControllerSettings {...gamepad} />
      </div>

      <div className="arcade-menu-view" hidden={menuView !== 'skins'}>
        {subView('skins')}
        <div className="arcade-menu-body">
          <SkinManager library={skinLibrary} />
        </div>
      </div>

      <div className="arcade-menu-view" hidden={menuView !== 'advanced'}>
        {subView('advanced')}
        <div className="arcade-menu-body">
          {sync.status === 'failed' && (
            <p className="arcade-menu-alert">
              {t('ArcadeMenu.yourLastGameSaveCouldNotReachCampUseTry', {
                message: sync.message,
              })}
            </p>
          )}
          {sync.status === 'conflict' && (
            <p className="arcade-menu-alert">
              {t('arcadeSync.campChangedElsewhere')}
            </p>
          )}
          <section
            className="arcade-advanced-section"
            aria-labelledby="arcade-save-tools"
          >
            <h3 id="arcade-save-tools">{t('ArcadeMenu.saveFiles')}</h3>
            <div className="arcade-menu-files">
              <button
                type="button"
                disabled={!canDownload}
                aria-describedby={
                  canDownload ? undefined : 'arcade-no-save-note'
                }
                onClick={downloadSave}
              >
                {t('common:actions.downloadSave')}
              </button>
              {canImportSave && (
                <button
                  type="button"
                  disabled={filesLocked}
                  aria-describedby="arcade-upload-note"
                  onClick={() => chooseSave()}
                >
                  {t('common:actions.uploadSave')}
                </button>
              )}
            </div>
            {canImportSave && (
              <p id="arcade-upload-note" className="arcade-menu-note">
                {t('ArcadeMenu.anUploadedSavStartsANewSessionAndReachesCamp')}
              </p>
            )}
            {!canDownload && (
              <p id="arcade-no-save-note" className="arcade-menu-note">
                {t('ArcadeMenu.thereIsNoSavToDownloadUntilYouSaveInside')}
              </p>
            )}
          </section>
          <section
            className="arcade-advanced-section"
            aria-labelledby="arcade-cartridge-tools"
          >
            <h3 id="arcade-cartridge-tools">{t('ArcadeMenu.gameCartridge')}</h3>
            <div className="arcade-menu-files">
              <button
                type="button"
                disabled={!rom}
                aria-describedby={rom ? undefined : 'arcade-no-rom-note'}
                onClick={() => downloadRom()}
              >
                {t('common:actions.downloadGameRom')}
              </button>
              <button
                type="button"
                disabled={filesLocked}
                onClick={() => chooseRom()}
              >
                {rom
                  ? t('common:actions.replaceGameRom')
                  : t('common:actions.chooseGameRom')}
              </button>
            </div>
            {!rom && (
              <p id="arcade-no-rom-note" className="arcade-menu-note">
                {t('ArcadeMenu.insertARomToDownloadItLater')}
              </p>
            )}
          </section>
        </div>
      </div>
    </>
  )
}
