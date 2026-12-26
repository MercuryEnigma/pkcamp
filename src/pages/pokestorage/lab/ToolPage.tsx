import { useTranslation } from 'react-i18next'
import { useId, type ReactNode } from 'react'
import { Panel } from '../../hub/Panel'
import { PcScreenHeader, type ScreenBack } from './PcScreenHeader'
import { PcTabs } from './PcTabs'
import { pcTabPanel } from './pcTabPanel'
import './toolPage.css'

export function UnsupportedToolPanel({
  label,
  message,
  id,
  role,
  'aria-labelledby': labelledBy,
}: {
  label: string
  message: string
  id?: string
  role?: string
  'aria-labelledby'?: string
}) {
  return (
    <Panel
      label={label}
      className="lab-unsupported-tool"
      id={id}
      role={role}
      aria-labelledby={labelledBy}
    >
      <p className="lab-unsupported-warning" role="status">
        {message}
      </p>
    </Panel>
  )
}

/** A tool screen's title, and its way back when it belongs to Research Tools. */
export type ToolHeading = { title: string; back?: ScreenBack }

/** A whole Lab screen that explains why its tool cannot run here. */
export function UnsupportedToolScreen({
  title,
  back,
  message,
}: ToolHeading & { message: string }) {
  return (
    <div className="pc-screen-body">
      <PcScreenHeader title={title} back={back} />
      <UnsupportedToolPanel label={title} message={message} />
    </div>
  )
}

/**
 * The layout shared by the Lab tools: the screen header with tabs for the
 * tool's two tasks, then the choices on the left and the GB-Link task on the
 * right. On phones the choices stack above the task.
 */
export function ToolPage<T extends string>({
  heading,
  label,
  options,
  value,
  onChange,
  disabled,
  unsupportedMessage,
  choicesTitle,
  choices,
  task,
}: {
  heading: ToolHeading
  label: string
  options: readonly (readonly [T, string])[]
  value: T
  onChange: (value: T) => void
  disabled?: boolean
  unsupportedMessage?: string
  choicesTitle?: string
  choices: ReactNode
  task: ReactNode
}) {
  const { t } = useTranslation(['lab', 'common'] as const)
  const panelId = useId()

  return (
    <div className="tool-page pc-screen-body">
      <PcScreenHeader title={heading.title} back={heading.back}>
        <PcTabs
          label={label}
          options={options}
          value={value}
          onChange={onChange}
          panelId={panelId}
          disabled={disabled}
        />
      </PcScreenHeader>
      {unsupportedMessage ? (
        <UnsupportedToolPanel
          label={t('ToolPage.task')}
          message={unsupportedMessage}
          {...pcTabPanel(panelId, value)}
        />
      ) : (
        <div className="tool-columns" {...pcTabPanel(panelId, value)}>
          <Panel label={t('ToolPage.choices')} resetScrollOn={value}>
            <h2>{choicesTitle ?? t('common:pokemon.overview')}</h2>
            {choices}
          </Panel>
          <Panel label={t('ToolPage.task')} resetScrollOn={value}>
            {task}
          </Panel>
        </div>
      )}
    </div>
  )
}
