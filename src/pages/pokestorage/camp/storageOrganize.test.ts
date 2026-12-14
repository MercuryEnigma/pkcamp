import { describe, expect, it } from 'vitest'
import { makeNode } from '../lab/testHelpers'
import { matchingSlots, planBoxSort, storageMatches } from './storageOrganize'

describe('Camp storage criteria', () => {
  it('matches all categories and requires every selected move by ID', () => {
    const mon = makeNode({
      nickname: 'Éclair',
      originalTrainerId: 7,
      level: 15,
    })
    const criteria = [
      { field: 'nickname', values: ['ecl'] },
      { field: 'trainerId', values: ['00007'] },
      { field: 'type', values: ['Ice', 'Poison'] },
      { field: 'level', values: ['15'], max: '16' },
      { field: 'move', values: ['33'] },
    ]
    expect(storageMatches(criteria)(mon)).toBe(true)
    expect(storageMatches(criteria)(makeNode({ ...mon, level: 14 }))).toBe(
      false
    )
    const bothMoves = storageMatches([
      ...criteria.slice(0, -1),
      { field: 'move', values: ['33', '45'] },
    ])
    expect(bothMoves(mon)).toBe(false)
    expect(
      bothMoves(
        makeNode({
          ...mon,
          moves: [mon.moves[0], { id: 45, name: 'Growl', pp: 40 }, null, null],
        })
      )
    ).toBe(true)
  })

  it('requires every selected ribbon by ID', () => {
    const champion = {
      id: 1,
      name: 'Champion',
      shortName: 'Champion',
      iconFile: 'champion.png',
    }
    const effort = {
      id: 2,
      name: 'Effort',
      shortName: 'Effort',
      iconFile: 'effort.png',
    }
    const matches = storageMatches([{ field: 'ribbon', values: ['1', '2'] }])
    expect(matches(makeNode({ ribbons: [champion] }))).toBe(false)
    expect(matches(makeNode({ ribbons: [champion, effort] }))).toBe(true)
  })

  it('keeps exact source positions and only matches forms of the selected species', () => {
    const unown = makeNode({ species: 201, form: 1 })
    const ignored = makeNode({ species: 386, form: 1 })
    expect(
      matchingSlots(
        [
          [null, ignored],
          [null, unown],
        ],
        storageMatches([{ field: 'form', values: ['201:1'] }])
      )
    ).toEqual([{ page: 1, slot: 1, pokemon: unown }])
  })
})

describe('box sort preview', () => {
  it('packs only selected boxes in slot order and preserves ties with a secondary key', () => {
    const first = makeNode({ level: 20, nickname: 'A' })
    const skipped = makeNode({ level: 100 })
    const tied = makeNode({ level: 20, nickname: 'A' })
    const ahead = makeNode({ level: 20, nickname: 'Z' })
    const boxes = [
      { name: 'First', slots: [null, first] },
      { name: 'Skipped', slots: [skipped, null] },
      { name: 'Third', slots: [tied, ahead] },
    ]
    const plan = planBoxSort(boxes, new Set([2, 0]), [
      { key: 'level', direction: 'asc' },
      { key: 'nickname', direction: 'desc' },
    ])
    expect(plan.boxes.map(({ index, slots }) => ({ index, slots }))).toEqual([
      { index: 0, slots: [ahead, first] },
      { index: 2, slots: [tied, null] },
    ])
    expect(plan.moves).toEqual([
      { from: { box: 2, slot: 1 }, to: { box: 0, slot: 0 } },
    ])
    expect(boxes[1].slots).toEqual([skipped, null])
    expect(boxes[0].slots).toEqual([null, first])
  })

  it.each(['asc', 'desc'] as const)(
    'keeps unknown ability last when sorting %s',
    (direction) => {
      const unknown = makeNode({ ability: null })
      const known = makeNode()
      expect(
        planBoxSort(
          [{ name: 'Active', slots: [unknown, known] }],
          new Set([0]),
          [{ key: 'ability', direction }]
        ).boxes[0].slots
      ).toEqual([known, unknown])
    }
  )
})
