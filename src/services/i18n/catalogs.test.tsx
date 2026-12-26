import { afterEach, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { PokeTransporter } from '../../pages/pokestorage/lab/PokeTransporter'
import { PokemonDetailsHeader } from '../../pages/pokestorage/PokemonDetails'
import { makeNode } from '../../pages/pokestorage/lab/testHelpers'
import { i18n } from './index'
import { english, resources } from './resources'

function strings(value: unknown, prefix = ''): Record<string, string> {
  if (!value || typeof value !== 'object') return {}
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) => {
      const path = prefix ? `${prefix}.${key}` : key
      return typeof child === 'string'
        ? [[path, child]]
        : Object.entries(strings(child, path))
    })
  )
}

function placeholders(value: string): string[] {
  return [...value.matchAll(/\{\{\s*-?\s*([^},\s]+)[^}]*\}\}/g)]
    .map((match) => match[1])
    .sort()
}

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('translated catalogs', () => {
  for (const [language, catalogs] of Object.entries(resources)) {
    if (language === 'en') continue
    for (const [namespace, translations] of Object.entries(catalogs)) {
      it(`${language}/${namespace} preserves English placeholder names`, () => {
        const source = strings(english[namespace as keyof typeof english])
        expect(Object.keys(strings(translations)).sort()).toEqual(
          Object.keys(source).sort()
        )
        for (const [key, value] of Object.entries(strings(translations))) {
          expect(
            source[key],
            `${namespace}:${key} must have an English source`
          ).toBeDefined()
          expect(
            placeholders(value),
            `${language}/${namespace}:${key}`
          ).toEqual(placeholders(source[key]))
          const componentTags = (text: string) =>
            [...text.matchAll(/<\/?([A-Za-z][\w-]*)\s*\/?>/g)]
              .map((match) => match[0])
              .sort()
          expect(
            componentTags(value),
            `${language}/${namespace}:${key} components`
          ).toEqual(componentTags(source[key]))
        }
      })
    }
  }

  it('uses shared labels for storage, actions and Pokémon across screens', () => {
    const common = strings(english.common)
    // Catch both a copied template and its literal button text.
    const shared = new Map(
      Object.entries(common)
        .filter(([key]) => /^(actions|storage|pokemon)\./.test(key))
        .flatMap(([key, value]) => {
          const label = value.replace(
            /\$t\(common:([\w.-]+)\)/g,
            (_, term: string) => common[term]
          )
          return [
            [label, key],
            [value, key],
          ] as const
        })
    )
    for (const [namespace, catalog] of Object.entries(english)) {
      if (namespace === 'common') continue
      for (const [key, value] of Object.entries(strings(catalog))) {
        const duplicate = shared.get(value)
        if (duplicate)
          throw new Error(`${namespace}:${key} duplicates common:${duplicate}`)
      }
    }
  })

  it.each(['en', 'es'] as const)(
    'resolves shared terminology in %s',
    async (language) => {
      await i18n.changeLanguage(language)
      expect(i18n.t('common:actions.chooseGameRom')).toBe(
        language === 'en' ? 'Choose game ROM' : 'Elegir ROM del juego'
      )
      expect(i18n.t('arcade:adventures.hack')).toBe(
        language === 'en' ? 'Play a ROM hack' : 'Jugar un hack de ROM'
      )
      expect(i18n.t('lab:PokemonView.ownedCount', { length: 3 })).toBe(
        language === 'en' ? 'Owned (3)' : 'En posesión (3)'
      )
      expect(i18n.t('common:storage.romReady')).toBe(
        language === 'en' ? 'Game ROM ready' : 'ROM del juego lista'
      )
      const all = strings(resources[language])
      for (const [key, value] of Object.entries(all)) {
        for (const [, ref] of value.matchAll(/\$t\(([\w-]+:[\w.-]+)\)/g))
          expect(all[ref.replace(':', '.')], key).toBeDefined()
      }
    }
  )

  it('renders the actual Pokémon level in Spanish Camp view mode', async () => {
    await i18n.changeLanguage('es')
    const html = renderToStaticMarkup(
      <PokemonDetailsHeader pokemon={makeNode({ level: 42 })} />
    )
    expect(html).toContain('Nv. 42')
    expect(html).not.toContain('{{')
    expect(i18n.t('pokemon-details:PokemonSlotIcon.lv', { level: 42 })).toBe(
      'Nv. 42'
    )
    expect(i18n.t('lab:PokemonView.lv', { level: 42 })).toBe(' Nv. 42')
  })
  it('opens Transporter with Spanish backup instructions and preserves the transfer warning', async () => {
    await i18n.changeLanguage('es')
    const html = renderToStaticMarkup(
      <PokeTransporter heading={{ title: i18n.t('lab:tools.transporter') }} />
    )
    expect(html).toContain(
      'Crea primero una copia de seguridad de ambos juegos'
    )
    const warning = i18n.t(
      'transporter:PokeTransporter.movedPokeMonLeaveYourOldGameBothSavesWill'
    )
    expect(warning).toContain(
      'Los Pokémon transferidos se eliminan del juego de origen para siempre.'
    )
    expect(warning).toContain('Se modificarán ambos juegos.')
    expect(html).not.toContain('copias no oficiales')
    expect(
      i18n.t(
        'transporter:PokeTransporter.insertTheGbaGameThatWillReceiveYourPokeMon'
      )
    ).toBe('Inserta el juego de GBA que recibirá tus Pokémon.')
    expect(html).not.toContain('Moved Pokémon')
    expect(html).not.toContain('{{')
  })

  it('does not reintroduce the word-substituted Spanish fragments', () => {
    const copy = Object.values(strings(resources.es))
    for (const text of copy) {
      expect(text).not.toMatch(
        /Moved Pokémon|Insert el|Atrás up|Tú need|Keep el|Reading el|could not|will receive|Choose your/
      )
    }
  })
})
