/** The attributes of the panel a `PcTabs` strip controls. */
export function pcTabPanel(panelId: string, value: string) {
  return {
    id: panelId,
    role: 'tabpanel',
    'aria-labelledby': `${panelId}-tab-${value}`,
  } as const
}
