/**
 * GET /api/actors and /api/actors/:id. dnd5e 6 data shapes are covered in
 * documents-v14.test.js; here are the requests and the other fields.
 */

import { ActorsAPI, formatSource, hasSpellProperty } from '../../scripts/routes/actors.js';

const api = new ActorsAPI();
const items = (...list) => new Map(list.map((item) => [item.id, item]));

describe('actor requests', () => {
  let savedActors;
  let res;

  beforeEach(() => {
    savedActors = global.game.actors;
    global.game.actors = new Map([
      ['a1', { id: 'a1', name: 'Tanis', type: 'character', items: items() }],
      ['a2', { id: 'a2', name: 'Orc Tamer', type: 'npc', items: items() }],
      ['a3', { id: 'a3', name: 'Orc', type: 'npc', items: items() }]
    ]);
    res = { json: jest.fn(), status: jest.fn(() => res) };
  });
  afterEach(() => {
    global.game.actors = savedActors;
  });

  const body = () => res.json.mock.calls[0][0];

  test.each([
    ['everyone', {}, ['a1', 'a2', 'a3']],
    ['a part of the name, in any case', { query: 'TA' }, ['a1', 'a2']],
    ['the exact type', { type: 'npc' }, ['a2', 'a3']],
    ['both', { query: 'ta', type: 'npc' }, ['a2']],
    ['up to the limit', { limit: '1' }, ['a1']]
  ])('search finds %s', (_name, query, ids) => {
    api.searchActors({ query }, res);
    expect(body().success).toBe(true);
    expect(body().data.map((a) => a.id)).toEqual(ids);
    expect(body().total).toBe(ids.length);
    expect(body().query).toEqual({ ...{ query: undefined, type: undefined, limit: 50 }, ...query });
  });

  test('by id: the actor, or 404', () => {
    api.getActor({ params: { id: 'a3' } }, res);
    expect(body()).toMatchObject({ success: true, data: { id: 'a3', name: 'Orc' } });

    res.json.mockClear();
    api.getActor({ params: { id: 'nope' } }, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(body()).toEqual({
      success: false,
      error: 'Actor not found',
      message: 'Actor with ID nope does not exist'
    });
  });

  test('answers 500 when Foundry throws', () => {
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
    global.game.actors = undefined;
    for (const call of [
      () => api.searchActors({ query: {} }, res),
      () => api.getActor({ params: { id: 'a1' } }, res)
    ]) {
      res.json.mockClear();
      res.status.mockClear();
      call();
      expect(res.status).toHaveBeenCalledWith(500);
      expect(body()).toMatchObject({ success: false, error: 'Internal server error' });
    }
    logged.mockRestore();
  });
});

describe('actor formatting', () => {
  test('summary reads dnd5e fields, then the flat ones other systems use', () => {
    const summary = (system) => api.formatActorSummary({ id: 'a', system });
    expect(
      summary({
        details: { level: 5, cr: 2, source: 'MM' },
        attributes: { hp: { value: 7, max: 30 }, ac: { value: 16 } }
      })
    ).toMatchObject({ level: 5, hp: { current: 7, max: 30 }, ac: 16, cr: 2, source: 'MM' });
    expect(
      summary({ level: 3, cr: 1, hp: { value: 4, max: 9 }, ac: { value: 12 }, source: 'X' })
    ).toMatchObject({ level: 3, hp: { current: 4, max: 9 }, ac: 12, cr: 1, source: 'X' });
    expect(summary(undefined)).toMatchObject({
      level: null,
      hp: { current: null, max: null },
      ac: null,
      cr: null,
      source: null,
      folder: null
    });
  });

  test('detail lists items, token, effects and texts', () => {
    const detail = api.formatActorDetail({
      id: 'a',
      img: 'a.webp',
      hasPlayerOwner: true,
      folder: { name: 'Party' },
      ownership: { default: 0 },
      flags: { x: 1 },
      prototypeToken: { texture: { src: 't.webp', scaleX: 2 }, disposition: 1 },
      system: { details: { biography: { value: '<p>Bio</p>' }, notes: 'N' } },
      items: items(
        { id: 'i1', name: 'Arrow', type: 'ammo', img: 'i.webp', system: { quantity: 20 } },
        { id: 'i2', name: 'Cloak', type: 'loot', img: 'c.webp' }
      ),
      effects: [{ id: 'e', name: 'Bless', img: 'e.svg', disabled: true, duration: { rounds: 10 } }]
    });
    expect(detail).toMatchObject({
      isPC: true,
      folder: 'Party',
      biography: '<p>Bio</p>',
      notes: 'N',
      token: { img: 't.webp', scale: 2, disposition: 1 },
      ownership: { default: 0 },
      flags: { x: 1 },
      spells: null
    });
    expect(detail.items).toEqual([
      { id: 'i1', name: 'Arrow', type: 'ammo', img: 'i.webp', quantity: 20 },
      { id: 'i2', name: 'Cloak', type: 'loot', img: 'c.webp', quantity: 1 }
    ]);
    expect(detail.effects).toEqual([
      { id: 'e', name: 'Bless', icon: 'e.svg', disabled: true, duration: { rounds: 10 } }
    ]);
  });

  test('detail of a bare actor', () => {
    expect(api.formatActorDetail({ id: 'a', img: 'a.webp', items: items() })).toMatchObject({
      abilities: {},
      skills: {},
      items: [],
      spells: null,
      biography: '',
      notes: '',
      token: { img: 'a.webp', scale: 1, disposition: 0 },
      effects: []
    });
  });

  test('abilities: the modifier is computed when it is not prepared', () => {
    expect(
      api.formatAbilities({
        str: { value: 15, mod: 3, save: 5, proficient: 1 },
        dex: { value: 15 },
        con: { value: 8, save: { value: 1 } },
        bad: null,
        odd: 'x'
      })
    ).toEqual({
      str: { value: 15, modifier: 3, save: 5, proficient: 1 },
      dex: { value: 15, modifier: 2, save: null, proficient: false },
      con: { value: 8, modifier: -1, save: 1, proficient: false }
    });
  });

  test('skills carry their numbers or defaults', () => {
    expect(
      api.formatSkills({
        ste: { value: 2, total: 9, proficient: 2, bonus: 1, passive: 19 },
        arc: {},
        bad: null
      })
    ).toEqual({
      ste: { value: 2, total: 9, proficient: 2, bonus: 1, passive: 19 },
      arc: { value: 0, total: null, proficient: false, bonus: 0, passive: 10 }
    });
  });

  test('spells are grouped by level, with slots', () => {
    const spell = (id, system) => ({ id, name: id, type: 'spell', system });
    const book = api.formatSpells({
      items: items(
        { id: 'sword', type: 'weapon' },
        spell('light', { level: 0, prepared: 0, method: 'spell' }),
        spell('shield', { level: 1, prepared: 2, school: 'abj', properties: ['vocal'] }),
        spell('sleep', {
          level: 1,
          preparation: { prepared: true, mode: 'prepared' },
          activation: { cost: 1 },
          range: { value: 90 },
          duration: { value: 1 },
          components: { material: true, concentration: true }
        })
      ),
      system: {
        spells: {
          spell1: { max: 4, value: 2 },
          spell9: {},
          spell10: { max: 1 },
          dc: 15,
          ability: 'int'
        }
      }
    });
    expect(Object.keys(book.spells)).toEqual(['0', '1']);
    expect(book.spells[0]).toMatchObject([{ id: 'light', prepared: false, method: 'spell' }]);
    expect(book.spells[1]).toEqual([
      {
        id: 'shield',
        name: 'shield',
        level: 1,
        school: 'abj',
        prepared: true,
        method: null,
        castingTime: '',
        range: '',
        duration: '',
        components: { verbal: true, somatic: false, material: false, concentration: false }
      },
      {
        id: 'sleep',
        name: 'sleep',
        level: 1,
        school: '',
        prepared: true,
        method: 'prepared',
        castingTime: 1,
        range: 90,
        duration: 1,
        components: { verbal: false, somatic: false, material: true, concentration: true }
      }
    ]);
    expect(book).toMatchObject({
      slots: { 1: { max: 4, value: 2 }, 9: { max: 0, value: 0 } },
      dc: 15,
      ability: 'int'
    });
    expect(book.slots[10]).toBeUndefined();
  });

  test('a source without a label falls back to its custom text, then the book', () => {
    expect(formatSource({ label: 'L', custom: 'C', book: 'B' })).toBe('L');
    expect(formatSource({ custom: 'C', book: 'B' })).toBe('C');
    expect(formatSource({ book: 'B' })).toBe('B');
    expect(formatSource({})).toBeNull();
    expect(hasSpellProperty(undefined, 'vocal')).toBe(false);
  });
});
