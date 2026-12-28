import { useCartridges } from './useCartridges'
import { useEffect } from 'react'
import {
  useSavedTheme,
  useSpriteStartup,
  useStorageSettings,
} from '../pokestorage/useStorage'
import { spriteSource } from '../../services/sprites/resources'

/** Startup shares provider-scoped preferences and pending reads with every zone. */
export function useHubStartup(onMenu: boolean) {
  const preferences = useStorageSettings()
  const { provider, sessionReady, ready, settings, error } = preferences
  // Warm the provider's own cache without blocking on unrelated files.
  useEffect(() => {
    if (sessionReady) void provider.prefetch().catch(() => {})
  }, [provider, sessionReady])
  const cartridges = useCartridges(onMenu && sessionReady ? provider : null)
  const sourceId = spriteSource(settings?.spriteSourceId)?.id ?? null
  useSpriteStartup(preferences)
  useSavedTheme(preferences)

  return {
    provider,
    cartridges,
    sessionReady,
    ready,
    sourceId,
    themeId: settings?.themeId ?? null,
    // The settings subscription publishes failures and successful retries
    // for the current provider, including after an account switch.
    error: error?.message,
    retry: () => {
      void provider.getSettings().catch(() => {})
    },
  }
}
