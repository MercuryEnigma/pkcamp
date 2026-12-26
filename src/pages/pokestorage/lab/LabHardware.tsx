import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import {
  esp32TradeDevice,
  gbLinkTradeDevice,
} from '../../../services/tradeDevice'
import type { LabMode } from '../../routing'
import { CartridgeSaves } from './CartridgeSaves'
import type { OpenLabMode } from './LabMenu'
import { MysteryGifts } from './MysteryGifts'
import { PokeTransporter } from './PokeTransporter'
import { ResearchTools } from './ResearchTools'
import { RomBiosDumps } from './RomBiosDumps'
import { UnsupportedToolScreen } from './ToolPage'

type HardwareMode = Exclude<LabMode, 'settings' | 'collection' | 'news'>

/** Keep the connection across hardware screens, release it when leaving them. */
export function LabHardware({
  mode,
  title,
  hack,
  blocked,
  onOpen,
}: {
  mode: HardwareMode
  title: string
  hack: boolean
  blocked: boolean
  onOpen: OpenLabMode
}) {
  const { t } = useTranslation(['arcade', 'services', 'lab'] as const)
  useEffect(
    () => () => {
      void gbLinkTradeDevice.disconnect().catch(() => {})
    },
    []
  )

  // Gifts, saves and dumps open from Research Tools and lead back to it.
  const heading = {
    title,
    back:
      mode === 'gifts' || mode === 'saves' || mode === 'dumps'
        ? {
            label: `‹ ${t('lab:tools.researchTools')}`,
            onClick: () => onOpen('tools'),
          }
        : undefined,
  }
  if (hack && (mode === 'gifts' || mode === 'saves')) {
    return (
      <UnsupportedToolScreen
        {...heading}
        message={t(
          blocked ? 'adventures.incompatible' : 'adventures.stockRequired'
        )}
      />
    )
  }
  const canUseSwitch =
    (mode === 'tools' || mode === 'gifts') && esp32TradeDevice.supported
  if (!gbLinkTradeDevice.supported && !canUseSwitch) {
    return (
      <UnsupportedToolScreen
        {...heading}
        message={t(
          'services:gbLinkTransport.thisBrowserSupportsNeitherWebusbNorWebSerial'
        )}
      />
    )
  }
  switch (mode) {
    case 'transporter':
      return <PokeTransporter heading={heading} />
    case 'tools':
      return <ResearchTools title={title} hack={hack} onOpen={onOpen} />
    case 'gifts':
      return <MysteryGifts heading={heading} />
    case 'saves':
      return <CartridgeSaves heading={heading} />
    case 'dumps':
      return <RomBiosDumps heading={heading} />
  }
}
