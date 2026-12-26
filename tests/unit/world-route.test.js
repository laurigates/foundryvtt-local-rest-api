/**
 * GET /api/world: what a client learns about the world.
 */

import { WorldAPI } from '../../scripts/routes/world.js';

/** A Foundry Collection: a Map whose filter, map and forEach run over the values. */
class FakeCollection extends Map {
  constructor(documents) {
    super(documents.map((doc) => [doc.id, doc]));
  }
  filter(predicate) {
    return [...this.values()].filter(predicate);
  }
}
const collection = (...documents) => new FakeCollection(documents);

function world() {
  const actors = collection(
    { id: 'a1', type: 'character', items: collection({ id: 'i1', type: 'weapon' }) },
    { id: 'a2', type: 'npc', items: collection({ id: 'i2', type: 'spell' }) },
    { id: 'a3', type: 'npc', items: collection() }
  );
  const scenes = collection({ id: 's1' }, { id: 's2' });
  scenes.active = { name: 'Tavern' };
  scenes.viewed = { id: 's2' };
  return {
    version: '14.369',
    paused: true,
    world: { id: 'w', title: 'World', system: 'dnd5e', authors: new Set(['Ann']) },
    system: {
      id: 'dnd5e',
      title: 'D&D',
      version: '6.0.6',
      authors: new Set([{ name: 'Atropos' }, {}, { name: 'Kim' }])
    },
    actors,
    items: collection({ id: 'i3', type: 'weapon' }, { id: 'i4', type: 'loot' }),
    scenes,
    journal: collection({ id: 'j1' }),
    tables: collection({ id: 't1' }, { id: 't2' }),
    macros: collection({ id: 'm1' }, { id: 'm2' }, { id: 'm3' }),
    playlists: collection(),
    users: collection(
      { id: 'gm', isGM: true, active: true },
      { id: 'p1', isGM: false, active: true },
      { id: 'p2', isGM: false, active: false }
    ),
    user: { id: 'gm', name: 'Gamemaster', isGM: true },
    combat: null,
    modules: new Map([
      ['on', { active: true, title: 'On', version: '1.0', authors: [{ name: 'Bo' }] }],
      ['off', { active: false, title: 'Off', version: '1.0' }]
    ]),
    settings: { get: jest.fn((namespace, key) => `${namespace}/${key}`) },
    folders: collection(
      {
        id: 'f1',
        name: 'Heroes',
        type: 'Actor',
        depth: 1,
        children: [{ id: 'f2' }],
        contents: [{ id: 'a1', name: 'Tanis', documentName: 'Actor' }]
      },
      { id: 'f2', name: 'Retired', type: 'Actor', depth: 2, folder: 'f1', parent: { id: 'f1' } },
      { id: 'f3', name: 'Lore', type: 'JournalEntry', depth: 1 }
    ),
    packs: new Map([
      [
        'dnd5e.items',
        {
          metadata: { name: 'items', label: 'Items', type: 'Item', packageType: 'system' },
          private: false,
          index: { size: 12 }
        }
      ],
      [
        'extra.monsters',
        {
          metadata: {
            name: 'monsters',
            type: 'Actor',
            packageType: 'module',
            packageName: 'extra'
          },
          private: true,
          index: { size: 3 }
        }
      ]
    ])
  };
}

describe('GET /api/world', () => {
  let savedGame;
  let res;

  beforeEach(() => {
    savedGame = global.game;
    global.game = world();
    res = { json: jest.fn(), status: jest.fn(() => res) };
  });
  afterEach(() => {
    global.game = savedGame;
  });

  const get = () => {
    new WorldAPI().getWorldInfo({}, res);
    const [body] = res.json.mock.calls[0];
    expect(body.success).toBe(true);
    return body.data;
  };

  test('counts documents by type, items on actors included', () => {
    expect(get().statistics).toEqual({
      actors: { total: 3, byType: { character: 1, npc: 2 } },
      items: { total: 2, byType: { weapon: 2, loot: 1, spell: 1 } },
      scenes: { total: 2, active: 'Tavern' },
      journals: { total: 1 },
      tables: { total: 2 },
      macros: { total: 3 },
      playlists: { total: 0 },
      users: { total: 3, online: 2, gm: 1 }
    });
  });

  test('names the world, the system and the session', () => {
    const data = get();
    expect(data).toMatchObject({ id: 'w', title: 'World', system: 'dnd5e', authors: ['Ann'] });
    expect(data.foundryVersion).toBe('14.369');
    expect(data.gameSystem).toMatchObject({
      id: 'dnd5e',
      version: '6.0.6',
      author: 'Atropos, Kim'
    });
    expect(data.session).toMatchObject({
      userId: 'gm',
      userName: 'Gamemaster',
      isGM: true,
      viewedScene: 's2',
      paused: true
    });
  });

  test('lists active modules only', () => {
    expect(get().modules).toEqual([{ id: 'on', title: 'On', version: '1.0', author: 'Bo' }]);
  });

  test('sorts folders by document type and links parents, children and contents', () => {
    const { folders } = get();
    expect(folders.actors).toEqual([
      {
        id: 'f1',
        name: 'Heroes',
        type: 'Actor',
        depth: 1,
        parent: null,
        children: ['f2'],
        contents: [{ id: 'a1', name: 'Tanis', type: 'Actor' }]
      },
      {
        id: 'f2',
        name: 'Retired',
        type: 'Actor',
        depth: 2,
        parent: 'f1',
        children: [],
        contents: []
      }
    ]);
    expect(folders.journals.map((f) => f.name)).toEqual(['Lore']);
    for (const other of ['items', 'scenes', 'tables', 'macros', 'playlists']) {
      expect(folders[other]).toEqual([]);
    }
  });

  test('names the module a compendium comes from', () => {
    const packs = get().compendiums;
    expect(packs.map((p) => [p.name, p.type, p.module, p.private, p.size])).toEqual([
      ['items', 'Item', null, false, 12],
      ['monsters', 'Actor', 'extra', true, 3]
    ]);
  });

  test('exposes the listed core settings only, and skips one that is not registered', () => {
    global.game.settings.get.mockImplementation((namespace, key) => {
      if (key === 'noCanvas') throw new Error('not registered');
      return `${namespace}/${key}`;
    });
    expect(get().settings).toEqual({
      'core.animateRollTable': 'core/animateRollTable',
      'core.chatBubbles': 'core/chatBubbles',
      'core.leftClickRelease': 'core/leftClickRelease',
      'core.language': 'core/language',
      'core.rollMode': 'core/rollMode',
      'core.time': 'core/time',
      'core.tokenDragPreview': 'core/tokenDragPreview'
    });
  });

  test('says so when there is no combat, scene or author', () => {
    global.game.scenes.active = null;
    global.game.scenes.viewed = null;
    global.game.system.authors = undefined;
    const data = get();
    expect(data.combat).toEqual({ active: false, combatId: null });
    expect(data.statistics.scenes.active).toBeNull();
    expect(data.session.viewedScene).toBeNull();
    expect(data.gameSystem.author).toBeNull();
  });

  test('lists combatants by initiative, those who have not rolled last', () => {
    const slow = { id: 'c1', name: 'Ogre', actorId: 'a2', initiative: 4, defeated: true };
    const unrolled = { id: 'c2', name: 'Goblin', actorId: 'a3', initiative: null, hidden: true };
    const fast = { id: 'c3', name: 'Tanis', actorId: 'a1', initiative: 19 };
    global.game.combat = {
      id: 'combat',
      scene: { name: 'Tavern' },
      round: 2,
      turn: 0,
      started: true,
      combatant: fast,
      combatants: collection(slow, unrolled, fast)
    };
    const { combat } = get();
    expect(combat).toMatchObject({
      active: true,
      combatId: 'combat',
      scene: 'Tavern',
      round: 2,
      turn: 0,
      combatantCount: 3,
      started: true,
      currentCombatant: { id: 'c3', name: 'Tanis', initiative: 19 }
    });
    expect(combat.initiative.map((c) => c.name)).toEqual(['Tanis', 'Ogre', 'Goblin']);
    expect(combat.initiative[1]).toMatchObject({ actorId: 'a2', initiative: 4, defeated: true });

    global.game.combat.combatant = null;
    global.game.combat.scene = null;
    expect(new WorldAPI().getCombatInfo()).toMatchObject({ currentCombatant: null, scene: null });
  });

  test('answers 500 when the world cannot be read', () => {
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
    global.game.world = undefined;
    new WorldAPI().getWorldInfo({}, res);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json.mock.calls[0][0]).toMatchObject({
      success: false,
      error: 'Internal server error'
    });
    logged.mockRestore();
  });
});
