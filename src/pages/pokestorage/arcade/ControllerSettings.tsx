import { useTranslation } from 'react-i18next'
import { GBA_BUTTONS, getBindingName } from './keyBindings'
import type { useArcadeGamepad } from './useArcadeGamepad'

export function ControllerSettings({
  available,
  controller,
  lastName,
  preview,
  capturing,
  capture,
  restoreDefaults,
}: ReturnType<typeof useArcadeGamepad>) {
  const { t } = useTranslation(['arcade', 'common'] as const)
  const names = getBindingName()
  const name = controller?.id || lastName || t('controller.unknown')

  const label = (control: string, standard: boolean) => {
    const [kind, index, sign] = control.split(':')
    if (standard) {
      if (kind === 'axis' && (index === '0' || index === '1')) {
        const direction =
          index === '0'
            ? sign === '+'
              ? names.right
              : names.left
            : sign === '+'
              ? names.down
              : names.up
        return t('controller.leftStick', { direction })
      }
      if (kind === 'button') {
        const direction = [names.up, names.down, names.left, names.right][
          Number(index) - 12
        ]
        if (direction) return t('controller.dPad', { direction })
      }
    }
    return kind === 'button'
      ? t('controller.button', { number: Number(index) + 1 })
      : t('controller.axis', { number: Number(index) + 1, sign })
  }

  return (
    <div className="arcade-menu-body">
      <p className="arcade-menu-note" role="status">
        {!available
          ? t('controller.unavailable')
          : controller
            ? t('controller.connected', { name })
            : lastName !== null
              ? t('controller.disconnected', { name })
              : t('controller.waiting')}
      </p>
      {available && !controller && (
        <p className="arcade-menu-note">
          {lastName !== null && <>{t('controller.waiting')} </>}
          {t('controller.pairing')}
        </p>
      )}
      {controller && (
        <div className="arcade-binding-editor">
          <p className="arcade-menu-note">{t('controller.remapHint')}</p>
          <p className="arcade-menu-note">
            {t('controller.preview', {
              buttons: preview.length
                ? preview.map((button) => names[button]).join(', ')
                : t('common:actions.none'),
            })}
          </p>
          <div className="arcade-binding-group arcade-controller-bindings">
            <ul>
              {GBA_BUTTONS.map((button) => {
                const binding =
                  controller.bindings[button]
                    .map((control) =>
                      label(control, controller.mapping === 'standard')
                    )
                    .join(' / ') || t('common:actions.none')
                return (
                  <li key={button}>
                    <button
                      type="button"
                      className="arcade-binding"
                      aria-pressed={capturing === button}
                      data-input-active={preview.includes(button) || undefined}
                      onClick={() =>
                        capture(capturing === button ? null : button)
                      }
                    >
                      <span>{names[button]}</span>
                      <span className="arcade-keycap">
                        {capturing === button
                          ? t('controller.capture')
                          : binding}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
          <button
            type="button"
            className="arcade-menu-link"
            onClick={restoreDefaults}
          >
            {t('controller.restoreDefaults')}
          </button>
        </div>
      )}
    </div>
  )
}
