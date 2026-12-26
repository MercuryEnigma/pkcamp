import { useTranslation, Trans } from 'react-i18next'
import { i18n } from '../../../services/i18n'
import { useState } from 'react'
import { readGbSave } from '../../../services/gbaSaveDump/readGbSave'
import type { GbaCartInfo } from '../../../services/gbaSaveDump/gbaCartClient'
import { launchTransporter } from '../../../services/pokeTransporter/launch'
import { gbLinkTradeDevice } from '../../../services/tradeDevice'
import { GbLinkTaskPanel } from '../GbLinkTaskPanel'
import { taskErrorMessage } from '../gbLinkTask'
import { OptionGroup } from '../../hub/OptionGroup'
import { ToolPage, type ToolHeading } from './ToolPage'
import { cartridgeFileName, downloadFile } from './downloadFile'
import './pokeTransporter.css'

type Backup = { bytes: Uint8Array; name: string }
type Side = 'gb' | 'gba'

const getTaskerror = () =>
  taskErrorMessage({
    cancelled: i18n.t(
      'transporter:PokeTransporter.cancelledResetTheGbaIntoMultibootModeBeforeRetrying'
    ),
    retry: i18n.t('transporter:PokeTransporter.resetTheGbaBeforeRetrying'),
  })

export function PokeTransporter({ heading }: { heading: ToolHeading }) {
  const { t } = useTranslation(['transporter', 'common'] as const)

  const [task, setTask] = useState<'backup' | 'send'>('backup')
  const [active, setActive] = useState<Side>('gb')
  const [busy, setBusy] = useState(false)
  const [backups, setBackups] = useState<Partial<Record<Side, Backup>>>({})

  const sides = [
    ['gb', t('PokeTransporter.gbGbcSource')],
    ['gba', t('PokeTransporter.gbaDestination')],
  ] as const

  return (
    <ToolPage
      heading={heading}
      label={t('common:actions.chooseATask')}
      options={[
        ['backup', t('PokeTransporter.backUpOptional')],
        ['send', t('PokeTransporter.sendToGba')],
      ]}
      value={task}
      onChange={setTask}
      disabled={busy}
      choicesTitle={
        task === 'send'
          ? t('PokeTransporter.whatYouNeed')
          : t('PokeTransporter.backUpOptional')
      }
      choices={
        task === 'send' ? (
          <>
            <p>{t('PokeTransporter.youNeedTwoSystemsBothGamesGbLinkAndA')}</p>
            <details>
              <summary>{t('PokeTransporter.whichGamesWork')}</summary>
              <p>
                {t(
                  'PokeTransporter.v121SupportsEnglishRedBlueYellowGoldSilver'
                )}
              </p>
            </details>
            <p>
              {t('PokeTransporter.movedPokeMonLeaveYourOldGameBothSavesWill')}
            </p>
            <p className="transporter-credits">
              <Trans
                ns="transporter"
                i18nKey="PokeTransporter.pokeTransporterGbV121ByStriatonLabTeam"
                components={{
                  part1: (
                    <a
                      href="https://github.com/Striaton-Lab-Team/Poke_Transporter_GB/releases/tag/1.2.1"
                      target="_blank"
                      rel="noreferrer"
                    />
                  ),
                  part2: (
                    <a
                      href="https://github.com/Striaton-Lab-Team/Poke_Transporter_GB/blob/1.2.1/docs/EZ_Flash_Omega_DE.md"
                      target="_blank"
                      rel="noreferrer"
                    />
                  ),
                }}
              />
            </p>
          </>
        ) : (
          <>
            <p>{t('PokeTransporter.backUpBothGamesFirstSoNothingIsLost')}</p>
            <OptionGroup
              label={t('PokeTransporter.backUpOptional')}
              layout="grid"
              options={sides}
              value={active}
              onChange={setActive}
              disabled={busy}
            />
            <ul className="transporter-backups">
              {sides.map(([side, label]) => {
                const backup = backups[side]
                return (
                  <li key={side} data-saved={backup ? '' : undefined}>
                    <strong>{label}</strong>
                    <span>
                      {backup
                        ? t('PokeTransporter.backedUp', { name: backup.name })
                        : t('PokeTransporter.notBackedUpYet')}
                    </span>
                    {backup && (
                      <button
                        type="button"
                        className="camp-text-btn"
                        onClick={() => downloadFile(backup.bytes, backup.name)}
                      >
                        {t('PokeTransporter.downloadAgain')}
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          </>
        )
      }
      task={
        task === 'send' ? (
          <GbLinkTaskPanel
            title={t('PokeTransporter.launchPokeTransporterGbV121')}
            startLabel={t('PokeTransporter.startPokeTransporterGb')}
            progressLabel={t('PokeTransporter.sendingPokeTransporter')}
            onBusyChange={setBusy}
            describeError={getTaskerror()}
            steps={[
              t('transporter:PokeTransporter.turnOffTheGba'),
              t(
                'transporter:PokeTransporter.insertTheGbaGameThatWillReceiveYourPokeMon'
              ),
              t(
                'transporter:PokeTransporter.connectGbLinkWithAGameBoyColorLinkCable'
              ),
              t('transporter:PokeTransporter.holdStartSelectAsYouTurnOnTheGba'),
            ]}
            run={async (options) => {
              await launchTransporter(options)
              return t('PokeTransporter.programSentFollowOnTheConsoles')
            }}
          >
            <h3>{t('PokeTransporter.onTheConsoles')}</h3>
            <ol className="camp-gba-steps">
              <li>
                {t('PokeTransporter.keepTheGbaRunningPokeTransporterTurnedOn')}
              </li>
              <li>{t('PokeTransporter.unplugGbLinkFromThatGba')}</li>
              <li>{t('PokeTransporter.putYourGbGbcGameInTheOtherSystem')}</li>
              <li>
                {t('PokeTransporter.joinTheTwoSystemsWithAGameBoyColorLink')}
              </li>
              <li>{t('PokeTransporter.followTheStepsOnTheGameScreens')}</li>
            </ol>
            <p className="transporter-warning">
              {t('PokeTransporter.aGbaLinkCableWillNotWork')}
            </p>
          </GbLinkTaskPanel>
        ) : (
          <GbLinkTaskPanel
            key={active}
            title={t('PokeTransporter.backUp2', {
              value1:
                active === 'gb'
                  ? t('transporter:PokeTransporter.gbGbcSource')
                  : t('transporter:PokeTransporter.gbaDestination'),
            })}
            onBusyChange={setBusy}
            startLabel={
              backups[active]
                ? t('PokeTransporter.backUpAgain')
                : t('common:actions.backUp')
            }
            progressLabel={t('common:status.readingTheSave')}
            describeError={getTaskerror()}
            afterStartSteps={
              active === 'gb'
                ? [
                    t(
                      'transporter:PokeTransporter.waitForTheGbcScreenOnTheGba'
                    ),
                    t('transporter:PokeTransporter.insertYourGbGbcGame'),
                    t(
                      'transporter:PokeTransporter.pressBOnTheGbaToBackUpTheSave'
                    ),
                  ]
                : undefined
            }
            steps={
              active === 'gb'
                ? [
                    t(
                      'transporter:PokeTransporter.connectGbLinkToYourGbaWithAGbcCable'
                    ),
                    t(
                      'transporter:PokeTransporter.turnOnTheGbaWithNoGameInserted'
                    ),
                  ]
                : [
                    t('transporter:PokeTransporter.connectGbLinkToYourGba'),
                    t('transporter:PokeTransporter.insertYourGbaGame'),
                    t(
                      'transporter:PokeTransporter.holdStartSelectAsYouTurnOnTheGba'
                    ),
                  ]
            }
            run={async (options) => {
              let info: GbaCartInfo | undefined
              let bytes: Uint8Array
              if (active === 'gb') {
                const lease = gbLinkTradeDevice.claim(options.signal)
                try {
                  bytes = await readGbSave(lease.transport, {
                    ...options,
                    signal: lease.signal,
                  })
                } finally {
                  lease.free()
                }
              } else {
                bytes = await gbLinkTradeDevice.readSave({
                  ...options,
                  onCartridge: (cartridge) => {
                    info = cartridge
                    options.onCartridge(cartridge)
                  },
                })
              }
              const name = info
                ? cartridgeFileName(info, 'sav')
                : 'GB-GBC-source.sav'
              setBackups((previous) => ({
                ...previous,
                [active]: { bytes, name },
              }))
              downloadFile(bytes, name)
              return t('PokeTransporter.downloadStartedTurnOffTheGba', {
                name: name,
              })
            }}
          />
        )
      }
    />
  )
}
