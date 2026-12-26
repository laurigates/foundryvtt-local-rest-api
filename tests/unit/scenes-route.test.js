/**
 * GET /api/scenes, /api/scenes/current and /api/scenes/:id.
 */

import { ScenesAPI } from '../../scripts/routes/scenes.js';

const api = new ScenesAPI();

function scene(overrides = {}) {
  return {
    id: 's1',
    name: 'Tavern',
    navName: 'The Inn',
    active: true,
    width: 4000,
    height: 3000,
    ...overrides
  };
}

describe('scene requests', () => {
  let savedScenes;
  let res;

  beforeEach(() => {
    savedScenes = global.game.scenes;
    const scenes = new Map([
      ['s1', scene()],
      ['s2', scene({ id: 's2', name: 'Old Mine', navName: '', active: false })],
      ['s3', scene({ id: 's3', name: 'Cellar', navName: 'Below the inn', active: false })],
      ['s4', { id: 's4' }]
    ]);
    scenes.active = scenes.get('s1');
    global.game.scenes = scenes;
    res = { json: jest.fn(), status: jest.fn(() => res) };
  });
  afterEach(() => {
    global.game.scenes = savedScenes;
  });

  const body = () => res.json.mock.calls[0][0];

  test('current: the active scene, or null without one', () => {
    api.getCurrentScene({}, res);
    expect(body()).toMatchObject({ success: true, data: { id: 's1', name: 'Tavern' } });

    res.json.mockClear();
    global.game.scenes.active = null;
    api.getCurrentScene({}, res);
    expect(body()).toEqual({ success: true, data: null, message: 'No active scene' });
  });

  test('by id: the scene, or 404', () => {
    api.getScene({ params: { id: 's2' } }, res);
    expect(body()).toMatchObject({ success: true, data: { id: 's2', name: 'Old Mine' } });
    expect(res.status).not.toHaveBeenCalled();

    res.json.mockClear();
    api.getScene({ params: { id: 'nope' } }, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(body()).toEqual({
      success: false,
      error: 'Scene not found',
      message: 'Scene with ID nope does not exist'
    });
  });

  test.each([
    ['the name', { query: 'MINE' }, ['s2']],
    ['the navigation name too', { query: 'inn' }, ['s1', 's3']],
    ['nothing', { query: 'castle' }, []],
    ['everything without a query', {}, ['s1', 's2', 's3', 's4']],
    ['up to the limit', { limit: '2' }, ['s1', 's2']]
  ])('search matches %s', (_name, query, ids) => {
    api.searchScenes({ query }, res);
    expect(body().success).toBe(true);
    expect(body().data.map((s) => s.id)).toEqual(ids);
    expect(body().total).toBe(ids.length);
    expect(body().query).toEqual({ query: query.query, limit: query.limit ?? 50 });
  });

  test('each request answers 500 when Foundry throws', () => {
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
    global.game.scenes = undefined;
    for (const call of [
      () => api.getCurrentScene({}, res),
      () => api.getScene({ params: { id: 's1' } }, res),
      () => api.searchScenes({ query: {} }, res)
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

describe('scene formatting', () => {
  test('summary and detail carry the scene settings', () => {
    const detail = api.formatSceneDetail(
      scene({
        thumb: 't.webp',
        navigation: true,
        grid: { type: 2, size: 140, color: '#112233', alpha: 0.5, distance: 10, units: 'm' },
        tokens: new Set([{ id: 't1' }, { id: 't2' }]),
        lights: new Set([{ id: 'l1' }]),
        folder: { name: 'Town' },
        environment: { darknessLevel: 0.7 },
        tokenVision: true,
        weather: 'rain',
        playlist: 'p1',
        playlistSound: 'ps1',
        journal: { id: 'j1', name: 'Notes', pages: ['secret'] },
        ownership: { default: 0 },
        flags: { a: 1 }
      })
    );
    expect(detail).toMatchObject({
      id: 's1',
      navName: 'The Inn',
      thumb: 't.webp',
      active: true,
      navigation: true,
      dimensions: { width: 4000, height: 3000, size: 140, distance: 10, units: 'm' },
      tokenCount: 2,
      lightCount: 1,
      folder: 'Town',
      darkness: 0.7,
      tokenVision: true,
      weather: 'rain',
      environment: { darknessLevel: 0.7 },
      grid: { type: 2, size: 140, color: '#112233', alpha: 0.5, distance: 10, units: 'm' },
      playlist: 'p1',
      playlistSound: 'ps1',
      ownership: { default: 0 },
      flags: { a: 1 }
    });
    expect(detail.journal).toEqual({ id: 'j1', name: 'Notes' });
    expect(detail.tokens.map((t) => t.id)).toEqual(['t1', 't2']);
    expect(detail.lights.map((l) => l.id)).toEqual(['l1']);
  });

  test('a bare scene gets defaults', () => {
    expect(api.formatSceneDetail({ id: 'x' })).toMatchObject({
      dimensions: { size: 100, distance: 5, units: 'ft' },
      grid: { type: 1, size: 100, color: '#000000', alpha: 0.2, distance: 5, units: 'ft' },
      tokenCount: 0,
      lightCount: 0,
      folder: null,
      darkness: 0,
      tokenVision: false,
      weather: null,
      environment: {},
      playlist: null,
      playlistSound: null,
      journal: null,
      tokens: [],
      lights: [],
      walls: [],
      sounds: [],
      notes: [],
      tiles: [],
      drawings: []
    });
  });

  test('darkness comes from Scene#darkness when there is no environment', () => {
    expect(api.formatSceneDetail(scene({ darkness: 0.4 })).darkness).toBe(0.4);
  });
});

/**
 * Per kind of placeable: the formatter, a document with every field set (its
 * keys are the answer's keys) and what a document without them is given.
 */
const PLACEABLES = {
  tokens: {
    full: {
      id: 't',
      name: 'Orc',
      x: 1,
      y: 2,
      width: 3,
      height: 4,
      rotation: 90,
      alpha: 0.5,
      hidden: true,
      locked: true,
      disposition: -1,
      displayName: 30,
      displayBars: 40,
      actorId: 'a',
      actorLink: true,
      elevation: 10,
      light: { dim: 20 },
      effects: ['prone']
    },
    source: { texture: { src: 'orc.webp', scaleX: 2 }, sight: { range: 60 } },
    renamed: { img: 'orc.webp', scale: 2, vision: { range: 60 } },
    defaults: {
      scale: 1,
      rotation: 0,
      alpha: 1,
      hidden: false,
      locked: false,
      disposition: 0,
      displayName: 0,
      displayBars: 0,
      actorLink: false,
      elevation: 0,
      vision: {},
      light: {},
      effects: []
    }
  },
  lights: {
    full: { id: 'l', x: 1, y: 2, rotation: 45, config: { dim: 20 }, hidden: true, locked: true },
    defaults: { rotation: 0, config: {}, hidden: false, locked: false }
  },
  walls: {
    full: {
      id: 'w',
      c: [0, 0, 10, 10],
      light: 20,
      move: 21,
      sight: 22,
      sound: 23,
      dir: 1,
      door: 2,
      ds: 3,
      flags: { a: 1 }
    },
    defaults: { light: 0, move: 0, sight: 0, sound: 0, dir: 0, door: 0, ds: 0, flags: {} }
  },
  sounds: {
    full: {
      id: 's',
      x: 1,
      y: 2,
      radius: 30,
      path: 'fire.ogg',
      repeat: true,
      volume: 0.8,
      walls: true,
      easing: true,
      hidden: true,
      locked: true
    },
    defaults: {
      radius: 0,
      path: '',
      repeat: false,
      volume: 0.5,
      walls: false,
      easing: false,
      hidden: false,
      locked: false
    }
  },
  notes: {
    full: {
      id: 'n',
      x: 1,
      y: 2,
      iconSize: 60,
      text: 'Trap',
      entryId: 'e',
      pageId: 'p',
      global: true
    },
    source: { texture: { src: 'pin.svg' }, textAnchor: { fontFamily: 'Signika', fontSize: 24 } },
    renamed: { icon: 'pin.svg', fontFamily: 'Signika', fontSize: 24 },
    defaults: { iconSize: 40, text: '', fontFamily: '', fontSize: 48, global: false }
  },
  tiles: {
    full: {
      id: 'ti',
      x: 1,
      y: 2,
      width: 3,
      height: 4,
      rotation: 15,
      alpha: 0.5,
      hidden: true,
      locked: true,
      overhead: true,
      roof: true,
      occlusion: { mode: 1 },
      video: { loop: true }
    },
    source: { texture: { src: 'rug.webp' } },
    renamed: { img: 'rug.webp' },
    defaults: {
      rotation: 0,
      alpha: 1,
      hidden: false,
      locked: false,
      overhead: false,
      roof: false,
      occlusion: {},
      video: {}
    }
  },
  drawings: {
    full: {
      id: 'd',
      author: 'gm',
      shape: { type: 'r' },
      x: 1,
      y: 2,
      strokeWidth: 3,
      strokeColor: '#111111',
      strokeAlpha: 0.4,
      fillType: 1,
      fillColor: '#222222',
      fillAlpha: 0.6,
      text: 'Here',
      fontFamily: 'Signika',
      fontSize: 24,
      textColor: '#333333',
      textAlpha: 0.7,
      hidden: true,
      locked: true
    },
    defaults: {
      shape: {},
      strokeWidth: 8,
      strokeColor: '#FFFFFF',
      strokeAlpha: 1,
      fillType: 0,
      fillColor: '#FFFFFF',
      fillAlpha: 0.5,
      text: '',
      fontFamily: '',
      fontSize: 48,
      textColor: '#FFFFFF',
      textAlpha: 1,
      hidden: false,
      locked: false
    }
  }
};

describe.each(Object.entries(PLACEABLES))(
  'scene %s',
  (kind, { full, source = {}, renamed = {}, defaults }) => {
    const format = (doc) => api.formatSceneDetail(scene({ [kind]: new Set([doc]) }))[kind][0];

    test('carry every field', () => {
      expect(format({ ...full, ...source })).toEqual({ ...full, ...renamed });
    });

    test('get defaults for the fields they lack', () => {
      expect(format({ id: 'x' })).toEqual({ id: 'x', ...defaults });
    });
  }
);

test('tokens, tiles and notes fall back to the pre-v10 image field', () => {
  expect(api.formatToken({ img: 'a.png' }).img).toBe('a.png');
  expect(api.formatTile({ img: 'b.png' }).img).toBe('b.png');
  expect(api.formatNote({ icon: 'c.png' }).icon).toBe('c.png');
});
