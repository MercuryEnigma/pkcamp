import { afterEach, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import natureData from '../../../vendor/pkhex-wasm/src/ts/gen/data/natures.json'
import { PokemonDetails } from '../../pages/pokestorage/PokemonDetails'
import { makeNode } from '../../pages/pokestorage/lab/testHelpers'
import { natureStatEffect } from '../pkhex'
import { initializeSpriteResolver } from '../sprites'
import {
  i18n,
  canonicalTerm,
  boxLabel,
  displayTerm,
  moveName,
  itemName,
  saveVersionLabel,
} from './index'
import { natureName } from './pokemonTerms'

// PKHeX's Spanish text_Natures_es.txt, in nature-ID order.
const spanishNames = [
  'Fuerte',
  'Huraña',
  'Audaz',
  'Firme',
  'Pícara',
  'Osada',
  'Dócil',
  'Plácida',
  'Agitada',
  'Floja',
  'Miedosa',
  'Activa',
  'Seria',
  'Alegre',
  'Ingenua',
  'Modesta',
  'Afable',
  'Mansa',
  'Tímida',
  'Alocada',
  'Serena',
  'Amable',
  'Grosera',
  'Cauta',
  'Rara',
]

afterEach(async () => {
  await i18n.changeLanguage('en')
})

it('displays all 25 Spanish nature names and resolves them again after a language change', async () => {
  await i18n.changeLanguage('es')
  expect(natureData.map(natureName)).toEqual(spanishNames)
  await i18n.changeLanguage('en')
  expect(natureData.map(natureName)).toEqual(
    natureData.map((nature) => nature.name)
  )
})

it('renders the translated nature in Camp without changing Pokémon data or stat effects', async () => {
  const nature = { id: 20, name: 'Calm' }
  const pokemon = makeNode({ nature })
  const original = JSON.stringify(pokemon)
  await i18n.changeLanguage('es')
  const html = renderToStaticMarkup(
    <PokemonDetails
      pokemon={pokemon}
      resolver={initializeSpriteResolver({ sourceId: 'test', manifest: [] })}
      view="movesTraits"
    />
  )
  expect(html).toContain('Naturaleza')
  expect(html).toContain('Serena')
  expect(html).not.toContain('Calm')
  expect(pokemon.nature).toBe(nature)
  expect(JSON.stringify(pokemon)).toBe(original)
  expect(natureStatEffect(pokemon.nature, 'attack')).toBe('-')
  expect(natureStatEffect(pokemon.nature, 'specialDefense')).toBe('+')
})

it('preserves missing and unrecognized nature values', async () => {
  await i18n.changeLanguage('es')
  expect(natureName(null)).toBeNull()
  expect(natureName({ id: 99, name: 'Custom nature' })).toBe('Custom nature')
  expect(natureName({ id: 0, name: 'Custom nature' })).toBe('Custom nature')
})

it('translates standard Gen 3 data while preserving custom names and storage values', async () => {
  await i18n.changeLanguage('es')
  expect(boxLabel('BOX 1', 0)).toBe('Caja 1')
  expect(boxLabel('Custom', 0)).toBe('Custom')
  expect(displayTerm('location', 'LITTLEROOT TOWN')).toBe('Villa Raíz')
  expect(displayTerm('location', 'Custom map')).toBe('Custom map')
  expect(i18n.t('pokedex:tm', { number: '01' })).toBe('MT01')
  expect(moveName(85, 'THUNDERBOLT')).toBe('Rayo')
  expect(moveName(85, 'Arc bolt')).toBe('Arc bolt')
  expect(itemName(13, 'Potion')).toBe('Poción')
  expect(itemName(13, 'Camp juice')).toBe('Camp juice')
  expect(displayTerm('ability', 'Overgrow')).toBe('Espesura')
  expect(displayTerm('type', 'Fire')).toBe('Fuego')
  expect(displayTerm('gender', 'Female')).toBe('Hembra')
  expect(displayTerm('nature', 'Calm')).toBe('Serena')
  expect(displayTerm('ribbon', 'Effort')).toBe('Esfuerzo')
  expect(canonicalTerm('move', 'Rayo')).toBe('Thunderbolt')
  expect(canonicalTerm('nature', 'Serena')).toBe('Calm')
  expect(saveVersionLabel('Ruby/Sapphire')).toBe('Rubí/Zafiro')
  await i18n.changeLanguage('en')
  expect(moveName(85)).toBe('Thunderbolt')
  expect(displayTerm('type', 'Fire')).toBe('Fire')
})
