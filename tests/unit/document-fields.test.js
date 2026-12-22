/**
 * Item, scene and world detail fields against dnd5e 6.x, Foundry v13 and v14.
 *
 * Doubles follow the public data models: dnd5e release-6.0.6
 * (`module/data/item/*`, `module/data/activity/*`, `module/data/shared/*`) and
 * the Foundry API docs for SceneData and CONST.FOG_EXPLORATION_MODES.
 */

import { ItemsAPI } from '../../scripts/routes/items.js';
import { ScenesAPI } from '../../scripts/routes/scenes.js';
import { WorldAPI } from '../../scripts/routes/world.js';

const damagePart = (formula, types = [], extra = {}) => ({
  formula,
  types: new Set(types),
  scaling: { mode: '', number: 1, formula: '' },
  ...extra
});

/** Foundry's Collection iterates over values, unlike a Map. */
class Activities extends Map {
  constructor(list) {
    super(list.map((activity, index) => [String(index), activity]));
  }
  [Symbol.iterator]() {
    return this.values();
  }
}

const item = (type, system) => ({ id: 'i1', name: 'Thing', type, flags: {}, effects: [], system });

function longsword() {
  const base = damagePart('1d8', ['slashing']);
  return item('weapon', {
    type: { value: 'martialM', baseItem: 'longsword' },
    properties: new Set(['ver', 'mgc']),
    armor: { value: null },
    damage: { base, versatile: damagePart('1d10', ['slashing']) },
    magicalBonus: 1,
    proficient: null,
    proficiencyMultiplier: 1,
    range: { value: null, long: null, reach: 5, units: 'ft' },
    rarity: 'uncommon',
    uses: { spent: 0, max: '', value: 0, recovery: [] },
    activities: new Activities([
      {
        type: 'attack',
        name: '',
        actionType: 'mwak',
        activation: { type: 'action', value: 1, condition: '' },
        attack: { bonus: '2', flat: false },
        // Prepared attack activities carry a flagged copy of the base damage.
        damage: {
          includeBase: true,
          parts: [damagePart('1d8', ['slashing'], { base: true }), damagePart('1d6', ['fire'])]
        },
        duration: { value: null, units: 'inst' },
        target: { template: { type: '', size: '' }, affects: { type: 'creature', count: 1 } }
      }
    ])
  });
}

describe('item details from dnd5e 6.x data', () => {
  const api = new ItemsAPI();

  test('weapon: type, attack and damage come from the item and its attack activity', () => {
    const detail = api.formatItemDetail(longsword());

    expect(detail.weapon).toEqual({
      weaponType: 'martialM',
      actionType: 'mwak',
      attack: { bonus: '2', flat: false },
      enchantment: 1,
      proficient: true
    });
    expect(detail.damage).toEqual({
      base: '1d8',
      versatile: '1d10',
      parts: [
        { formula: '1d8', type: 'slashing' },
        { formula: '1d6', type: 'fire' }
      ]
    });
    expect(detail.activation).toEqual({ type: 'action', cost: 1, condition: '' });
    expect(detail.target).toMatchObject({ value: 1, type: 'creature', units: null });
  });

  test('properties lists the members of the properties Set', () => {
    const { properties } = api.formatItemDetail(longsword());
    expect(properties).toEqual({ ver: true, mgc: true, magical: true });
  });

  test('damage a creature chooses the type of names every type', () => {
    const orb = item('spell', {
      level: 1,
      activities: new Activities([
        { type: 'attack', damage: { parts: [damagePart('3d8', ['acid', 'cold'])] } }
      ])
    });
    expect(api.formatItemDetail(orb).damage.parts).toEqual([{ formula: '3d8', type: 'acid/cold' }]);
  });

  test('armor: category and a zero dexterity cap are kept', () => {
    const plate = item('equipment', {
      type: { value: 'heavy' },
      properties: new Set(['stealthDisadvantage']),
      armor: { value: 18, dex: 0, magicalBonus: '' },
      activities: new Activities([])
    });
    const detail = api.formatItemDetail(plate);
    expect(detail.armor).toEqual({ type: 'heavy', value: 18, dex: 0, magicalBonus: 0 });
    expect(detail.properties).toEqual({ stealthDisadvantage: true, armor: true });
    expect(detail.damage).toBeNull();
    expect(detail.weapon).toBeNull();
  });

  test('properties stored as an object of booleans, as before dnd5e 3', () => {
    const rapier = item('weapon', { properties: { fin: true, hvy: false } });
    expect(api.formatItemDetail(rapier).properties).toEqual({ fin: true });
  });

  test("a melee weapon's reach is reported beside its range", () => {
    const range = { value: 20, long: 60, reach: 5, units: 'ft' };
    expect(api.formatItemDetail(item('weapon', { range })).range).toEqual(range);
    expect(api.formatItemDetail(item('loot', {})).range.reach).toBeNull();
  });

  test('a recovery formula string, as before dnd5e 4, does not break the detail', () => {
    const wand = item('consumable', {
      uses: { value: 3, max: 7, per: 'day', recovery: '1d6 + 1' }
    });
    const detail = api.formatItemDetail(wand);
    expect(detail.uses).toEqual({ value: 3, max: 7, per: 'day', recovery: '1d6 + 1' });
    expect(detail.recharge).toEqual({ value: null, charged: true });
  });

  test('recharge from before dnd5e 4 is read from its own field', () => {
    const breath = (charged) =>
      item('feat', { uses: { recovery: '' }, recharge: { value: 5, charged } });
    expect(api.formatItemDetail(breath(false)).recharge).toEqual({ value: 5, charged: false });
    expect(api.formatItemDetail(breath(true)).recharge).toEqual({ value: 5, charged: true });
  });

  test('equipment without an armor class is not armor', () => {
    const ring = item('equipment', { type: { value: 'ring' }, armor: { value: null, dex: null } });
    const detail = api.formatItemDetail(ring);
    expect(detail.armor).toBeNull();
    expect(detail.properties.armor).toBeUndefined();
  });

  test('consumable: type, healing, consumption and uses', () => {
    const potion = item('consumable', {
      type: { value: 'potion', subtype: '' },
      damage: { base: damagePart('') },
      uses: {
        spent: 1,
        max: 3,
        value: 2,
        autoDestroy: true,
        recovery: [{ period: 'dawn', type: 'formula', formula: '1d3' }]
      },
      activities: new Activities([
        {
          type: 'heal',
          activation: { type: 'bonus', value: null, condition: '' },
          healing: damagePart('2d4 + 2', ['healing']),
          consumption: { targets: [{ type: 'itemUses', target: '', value: '1' }] }
        }
      ])
    });
    const detail = api.formatItemDetail(potion);
    expect(detail.consumable).toEqual({
      type: 'potion',
      subtype: '',
      autoDestroy: true,
      consume: { type: 'itemUses', target: '', amount: '1' }
    });
    expect(detail.damage.parts).toEqual([{ formula: '2d4 + 2', type: 'healing' }]);
    expect(detail.uses).toEqual({
      value: 2,
      max: 3,
      per: 'dawn',
      recovery: [{ period: 'dawn', type: 'formula', formula: '1d3' }]
    });
  });

  test('uses without a prepared value are max minus spent', () => {
    const wand = item('equipment', { uses: { spent: 2, max: 7, recovery: [] } });
    expect(api.formatItemDetail(wand).uses).toMatchObject({ value: 5, max: 7, per: null });
  });

  test('recharge comes from a "recharge" recovery period', () => {
    const breath = (spent) =>
      item('feat', { uses: { spent, max: 1, recovery: [{ period: 'recharge', formula: '5' }] } });
    expect(api.formatItemDetail(breath(1)).recharge).toEqual({ value: 5, charged: false });
    expect(api.formatItemDetail(breath(0)).recharge).toEqual({ value: 5, charged: true });
    expect(api.formatItemDetail(item('feat', {})).recharge).toEqual({ value: null, charged: true });
  });

  test('spell: components, preparation, target and scaling', () => {
    const system = {
      level: 3,
      school: 'evo',
      method: 'spell',
      prepared: 2,
      properties: new Set(['vocal', 'somatic', 'material', 'concentration']),
      materials: { value: 'bat guano', consumed: false, cost: 0, supply: 0 },
      activation: { type: 'action', value: 1, condition: '' },
      duration: { value: '1', units: 'minute' },
      range: { value: 150, units: 'ft' },
      target: { template: { type: 'sphere', size: 20, width: '', units: 'ft' }, affects: {} },
      activities: new Activities([
        {
          type: 'save',
          damage: {
            parts: [
              damagePart('8d6', ['fire'], {
                denomination: 6,
                scaling: { mode: 'whole', number: 1, formula: '' }
              })
            ]
          }
        }
      ])
    };
    const detail = api.formatItemDetail(item('spell', system));
    expect(detail.spell).toMatchObject({
      components: {
        vocal: true,
        somatic: true,
        material: true,
        ritual: false,
        concentration: true
      },
      preparation: { mode: 'always', prepared: true },
      scaling: { mode: 'whole', formula: '1d6' }
    });
    expect(detail.target).toEqual({ value: 20, width: null, units: 'ft', type: 'sphere' });
    expect(detail.activation.cost).toBe(1);
    expect(detail.duration).toEqual({ value: '1', units: 'minute' });
    expect(detail.weapon).toBeNull();

    const known = item('spell', { ...system, prepared: 0 });
    expect(api.formatItemDetail(known).spell.preparation).toEqual({
      mode: 'spell',
      prepared: false
    });
  });

  test.each([[{ mode: 'prepared', prepared: true }], [{ mode: 'always', prepared: false }]])(
    'spell preparation %j from before dnd5e 5 is kept',
    (preparation) => {
      const spell = item('spell', { level: 1, preparation });
      expect(api.formatItemDetail(spell).spell.preparation).toEqual(preparation);
    }
  );

  test('the deprecated preparation getter is not read when its successors exist', () => {
    const system = { level: 1, method: 'spell', prepared: 1 };
    const getter = jest.fn();
    Object.defineProperty(system, 'preparation', { get: getter });
    expect(api.formatItemDetail(item('spell', system)).spell.preparation).toEqual({
      mode: 'spell',
      prepared: true
    });
    expect(getter).not.toHaveBeenCalled();
  });

  test('an item from a system without these fields still formats', () => {
    const detail = api.formatItemDetail(item('loot', {}));
    expect(detail).toMatchObject({
      damage: null,
      armor: null,
      weapon: null,
      consumable: null,
      spell: null
    });
  });
});

describe('scene lighting and fog', () => {
  const api = new ScenesAPI();
  const globalLight = (enabled, max = 1) => ({ enabled, darkness: { min: 0, max } });

  test('v14: global light under environment, fog mode, overlay on the Level', () => {
    const detail = api.formatSceneDetail({
      environment: { darknessLevel: 0.4, globalLight: globalLight(true, 0.7) },
      fog: { mode: 2 },
      initialLevel: { background: {}, foreground: {}, fog: { src: 'fog.webp' } }
    });
    expect(detail).toMatchObject({
      darkness: 0.4,
      globalLight: true,
      hasGlobalThreshold: true,
      globalLightThreshold: 0.7,
      fogExploration: true,
      fogOverlay: 'fog.webp'
    });
  });

  test('v14: disabled fog and unlimited global light', () => {
    const detail = api.formatSceneDetail({
      environment: { globalLight: globalLight(false) },
      fog: { mode: 0 },
      initialLevel: {}
    });
    expect(detail).toMatchObject({
      globalLight: false,
      hasGlobalThreshold: false,
      globalLightThreshold: null,
      fogExploration: false,
      fogOverlay: null
    });
  });

  test('v13: fog.exploration and fog.overlay', () => {
    const detail = api.formatSceneDetail({
      environment: { globalLight: globalLight(true, 0) },
      fog: { exploration: true, overlay: 'old.webp' }
    });
    expect(detail).toMatchObject({
      fogExploration: true,
      fogOverlay: 'old.webp',
      hasGlobalThreshold: true,
      globalLightThreshold: 0
    });
  });
});

describe('world packages', () => {
  test('authors and pack owners are readable after JSON', () => {
    const authors = new Set([{ name: 'Atropos' }, { name: 'Kim' }]);
    const collection = () => Object.assign(new Map(), { filter: () => [], forEach: () => {} });
    const pack = (packageType, packageName) => ({
      metadata: { name: 'p', packageType, packageName },
      index: new Map()
    });
    global.game = {
      world: { id: 'w', title: 'W', authors: new Set([{ name: 'GM' }]) },
      system: { id: 'dnd5e', authors },
      modules: new Map([
        ['m', { active: true, title: 'M', authors }],
        ['n', { active: true, title: 'N' }]
      ]),
      packs: new Map([
        ['a', pack('module', 'm')],
        ['b', pack('system', 'dnd5e')]
      ]),
      user: {},
      settings: { get: () => null },
      folders: { filter: () => [] },
      ...Object.fromEntries(
        ['actors', 'items', 'scenes', 'journal', 'tables', 'macros', 'playlists', 'users'].map(
          (name) => [name, collection()]
        )
      )
    };

    const info = JSON.parse(JSON.stringify(new WorldAPI().formatWorldInfo()));

    expect(info.authors).toEqual([{ name: 'GM' }]);
    expect(info.gameSystem.author).toBe('Atropos, Kim');
    expect(info.modules.map((module) => module.author)).toEqual(['Atropos, Kim', null]);
    expect(info.compendiums.map((entry) => entry.module)).toEqual(['m', null]);
  });
});
