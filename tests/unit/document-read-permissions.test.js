/**
 * Per-document read checks (#15, #50).
 *
 * Real Foundry documents have `canUserModify`, which knows only the actions
 * `view`/`create`/`update`/`delete`, and `testUserPermission`, which compares
 * ownership against a level name. The doubles below behave that way, so a
 * read check that asks `canUserModify(user, 'read')` fails for everyone below
 * GM, as it does in Foundry. Embedded items take their parent actor's
 * ownership, as `Item#testUserPermission` does for an item on an actor.
 */

import { SocketMessageHandler } from '../../scripts/socket-handler.js';
import { PermissionValidator } from '../../scripts/security/permissions.js';

const API_KEY = 'test-api-key';
const LEVELS = { NONE: 0, LIMITED: 1, OBSERVER: 2, OWNER: 3 };

function foundryDocument(fields) {
  const doc = {
    system: {},
    ownership: { default: 0 },
    ...fields,
    // Foundry finds no `read` entry in metadata.permissions and answers false
    canUserModify: jest.fn(() => false),
    testUserPermission(user, level) {
      if (user.isGM) return true;
      const own = this.ownership[user.id] ?? this.ownership.default ?? 0;
      // Foundry accepts a level name or its number
      return own >= (typeof level === 'string' ? LEVELS[level] : level);
    }
  };
  return doc;
}

function scene(id, name, ownership) {
  return foundryDocument({ id, name, documentName: 'Scene', ownership, tokens: new Map() });
}

function bridgeRequest(type, { query = {}, params = {} } = {}) {
  return {
    type,
    requestId: `req_${type}`,
    auth: { apiKey: API_KEY },
    params: { query, params },
    body: null
  };
}

const player = { id: 'player1', name: 'Player', role: 1, isGM: false };
const gm = { id: 'gm1', name: 'GM', role: 4, isGM: true };

describe('validateDocumentPermission read (#15)', () => {
  const validator = new PermissionValidator();

  test('a non-GM with LIMITED ownership may read a Foundry document', () => {
    const doc = foundryDocument({ id: 'a', ownership: { player1: 1 } });

    expect(validator.validateDocumentPermission(player, doc, 'read').success).toBe(true);
    expect(doc.canUserModify).not.toHaveBeenCalledWith(player, 'read');
  });

  test('a non-GM without ownership is refused', () => {
    const doc = foundryDocument({ id: 'a', ownership: { default: 0 } });

    const result = validator.validateDocumentPermission(player, doc, 'read');
    expect(result.success).toBe(false);
    expect(result.error).toBe('Forbidden');
  });
});

describe('read checks through SocketMessageHandler (#50)', () => {
  let handler;

  beforeEach(() => {
    const readableActor = foundryDocument({
      id: 'actorMine000001',
      name: 'Mine',
      type: 'character',
      documentName: 'Actor',
      ownership: { player1: 3 },
      items: new Map()
    });
    const hiddenActor = foundryDocument({
      id: 'actorHidden0001',
      name: 'Hidden',
      type: 'npc',
      documentName: 'Actor',
      ownership: { default: 0 },
      items: new Map()
    });
    const limitedActor = foundryDocument({
      id: 'actorLimited001',
      name: 'Glimpsed',
      type: 'npc',
      documentName: 'Actor',
      ownership: { player1: 1 },
      items: new Map()
    });
    limitedActor.items.set(
      'itemOnLimited01',
      foundryDocument({
        id: 'itemOnLimited01',
        name: 'Dagger',
        type: 'weapon',
        documentName: 'Item'
      })
    );
    readableActor.items.set(
      'itemOnMine00001',
      foundryDocument({ id: 'itemOnMine00001', name: 'Rope', type: 'loot', documentName: 'Item' })
    );
    hiddenActor.items.set(
      'itemOnHidden001',
      foundryDocument({
        id: 'itemOnHidden001',
        name: 'Secret Map',
        type: 'loot',
        documentName: 'Item'
      })
    );

    global.game = {
      user: player,
      actors: new Map([
        [readableActor.id, readableActor],
        [hiddenActor.id, hiddenActor],
        [limitedActor.id, limitedActor]
      ]),
      items: new Map([
        [
          'worldShared0001',
          foundryDocument({
            id: 'worldShared0001',
            name: 'Potion',
            type: 'consumable',
            documentName: 'Item',
            ownership: { default: 1 }
          })
        ],
        [
          'worldObserved01',
          foundryDocument({
            id: 'worldObserved01',
            name: 'Lantern',
            type: 'equipment',
            documentName: 'Item',
            ownership: { default: 2 },
            system: { rarity: 'common' }
          })
        ],
        [
          'worldHidden0001',
          foundryDocument({
            id: 'worldHidden0001',
            name: 'Artifact',
            type: 'equipment',
            documentName: 'Item',
            ownership: { default: 0 }
          })
        ]
      ]),
      scenes: new Map([
        ['sceneShared0001', scene('sceneShared0001', 'Tavern', { default: 2 })],
        ['sceneHidden0001', scene('sceneHidden0001', 'Lair', { default: 0 })],
        ['sceneLimited001', scene('sceneLimited001', 'Road', { default: 1 })]
      ]),
      settings: { get: jest.fn().mockReturnValue(false) }
    };
    handler = new SocketMessageHandler();
    handler.authenticate = async (message) => message;
  });

  async function get(type, id) {
    return handler.handleMessage(bridgeRequest(type, { params: { id } }));
  }

  async function searchIds(type) {
    const response = await handler.handleMessage(bridgeRequest(type));
    expect(response.success).toBe(true);
    return response.data.data.map((entry) => entry.id).sort();
  }

  test('actors.get answers a non-GM owner of a Foundry actor (#15)', async () => {
    const response = await get('actors.get', 'actorMine000001');

    expect(response.success).toBe(true);
    expect(response.data.data.id).toBe('actorMine000001');
  });

  test('actors.search lists the actors a non-GM may read (#15)', async () => {
    expect(await searchIds('actors.search')).toEqual(['actorLimited001', 'actorMine000001']);
  });

  describe('items.get', () => {
    test.each([
      ['worldShared0001', true],
      ['worldHidden0001', false],
      ['itemOnMine00001', true],
      ['itemOnHidden001', false]
    ])('%s readable by a non-GM: %s', async (id, readable) => {
      const response = await get('items.get', id);

      expect(response.success).toBe(readable);
      if (readable) {
        expect(response.data.data.id).toBe(id);
      } else {
        expect(response.error).toBe('Forbidden');
      }
    });

    test('a GM reads every item', async () => {
      game.user = gm;
      for (const id of ['worldHidden0001', 'itemOnHidden001']) {
        expect((await get('items.get', id)).success).toBe(true);
      }
    });
  });

  test('items.search lists the world and embedded items a non-GM may read', async () => {
    expect(await searchIds('items.search')).toEqual([
      'itemOnMine00001',
      'worldObserved01',
      'worldShared0001'
    ]);
  });

  test('items.search lists every item for a GM', async () => {
    game.user = gm;
    expect(await searchIds('items.search')).toHaveLength(6);
  });

  test.each([
    ['sceneShared0001', true],
    ['sceneHidden0001', false]
  ])('scenes.get %s readable by a non-GM: %s', async (id, readable) => {
    const response = await get('scenes.get', id);

    expect(response.success).toBe(readable);
    if (!readable) expect(response.error).toBe('Forbidden');
  });

  test('scenes.search lists the scenes a non-GM may read', async () => {
    expect(await searchIds('scenes.search')).toEqual(['sceneLimited001', 'sceneShared0001']);
  });

  test('scenes.search lists every scene for a GM', async () => {
    game.user = gm;
    expect(await searchIds('scenes.search')).toEqual([
      'sceneHidden0001',
      'sceneLimited001',
      'sceneShared0001'
    ]);
  });

  test('scenes.get answers the active scene to a non-GM, as scenes.current does', async () => {
    game.scenes.active = game.scenes.get('sceneHidden0001');

    const response = await get('scenes.get', 'sceneHidden0001');

    expect(response.success).toBe(true);
    expect(response.data.data.id).toBe('sceneHidden0001');
  });

  test('scenes.search keeps the active scene for a non-GM', async () => {
    game.scenes.active = game.scenes.get('sceneHidden0001');

    expect(await searchIds('scenes.search')).toEqual([
      'sceneHidden0001',
      'sceneLimited001',
      'sceneShared0001'
    ]);
  });

  test("an embedded item follows its actor's ownership, not its own", async () => {
    const item = game.actors.get('actorHidden0001').items.get('itemOnHidden001');
    item.ownership = { player1: 3 };

    const response = await get('items.get', 'itemOnHidden001');

    expect(response.success).toBe(false);
    expect(response.error).toBe('Forbidden');
  });

  test('a search hit whose owning actor is gone is dropped', async () => {
    jest.spyOn(handler.handlers.items, 'searchItems').mockImplementation((_req, res) =>
      res.json({
        success: true,
        data: [{ id: 'orphanItem00001', owner: { id: 'actorGone000001', name: 'Gone' } }],
        total: 1
      })
    );

    expect(await searchIds('items.search')).toEqual([]);
  });

  describe('what a LIMITED reader gets', () => {
    const LIMITED_ITEM = ['id', 'img', 'name', 'type'];
    const LIMITED_SCENE = ['active', 'id', 'img', 'name', 'navName', 'navigation', 'thumb'];
    const keys = (data) => Object.keys(data).sort();

    test('a LIMITED world item answers id, name, type and img only', async () => {
      const response = await get('items.get', 'worldShared0001');

      expect(response.success).toBe(true);
      expect(keys(response.data.data)).toEqual(LIMITED_ITEM);
    });

    test('an OBSERVER world item answers in full', async () => {
      const response = await get('items.get', 'worldObserved01');

      expect(response.data.data.rarity).toBe('common');
    });

    test('an item on a LIMITED actor is refused, since limited sheets hide inventory', async () => {
      const response = await get('items.get', 'itemOnLimited01');

      expect(response.success).toBe(false);
      expect(response.error).toBe('Forbidden');
    });

    test('LIMITED item search hits carry the limited fields only', async () => {
      const response = await handler.handleMessage(bridgeRequest('items.search'));
      const potion = response.data.data.find((entry) => entry.id === 'worldShared0001');
      const lantern = response.data.data.find((entry) => entry.id === 'worldObserved01');

      expect(keys(potion)).toEqual(LIMITED_ITEM);
      expect(lantern.rarity).toBe('common');
    });

    test('a LIMITED scene answers its navigation fields only', async () => {
      const response = await get('scenes.get', 'sceneLimited001');

      expect(response.success).toBe(true);
      expect(keys(response.data.data)).toEqual(LIMITED_SCENE);
    });

    test('LIMITED scene search hits carry the navigation fields only', async () => {
      const response = await handler.handleMessage(bridgeRequest('scenes.search'));
      const road = response.data.data.find((entry) => entry.id === 'sceneLimited001');

      expect(keys(road)).toEqual(LIMITED_SCENE);
    });

    test('an OBSERVER scene and the active scene answer in full', async () => {
      game.scenes.active = game.scenes.get('sceneHidden0001');

      expect((await get('scenes.get', 'sceneShared0001')).data.data).toHaveProperty('dimensions');
      expect((await get('scenes.get', 'sceneHidden0001')).data.data).toHaveProperty('dimensions');
    });

    test('a GM gets full payloads', async () => {
      game.user = gm;

      expect(keys((await get('items.get', 'worldShared0001')).data.data)).not.toEqual(LIMITED_ITEM);
      expect((await get('scenes.get', 'sceneLimited001')).data.data).toHaveProperty('dimensions');
    });
  });

  test('a missing id still reaches the route, which answers 404', async () => {
    const response = await get('items.get', 'missingItem0001');

    expect(response.success).toBe(false);
    expect(response.message).toBe('Item with ID missingItem0001 does not exist');
  });
});
