/**
 * SocketMessageHandler: what each named operation reaches, and how refusals and
 * failures are answered. The route handlers are stubs; everything else is real.
 */

import { SocketMessageHandler } from '../../scripts/socket-handler.js';

const ID = 'actor00000000001';
const gm = { id: 'gm1', name: 'Mestari', role: 4, isGM: true };
const player = { id: 'p1', name: 'Pelaaja', role: 1, isGM: false };

/** operation -> [handler category, method] */
const OPERATIONS = {
  'actors.search': ['actors', 'searchActors'],
  'actors.get': ['actors', 'getActor'],
  'items.search': ['items', 'searchItems'],
  'items.get': ['items', 'getItem'],
  'scenes.search': ['scenes', 'searchScenes'],
  'scenes.get': ['scenes', 'getScene'],
  'scenes.current': ['scenes', 'getCurrentScene'],
  'world.info': ['world', 'getWorldInfo'],
  'dice.roll': ['dice', 'rollDice'],
  'compendium.search': ['compendium', 'searchCompendium'],
  'diagnostics.logs': ['diagnostics', 'getRecentLogs'],
  'diagnostics.search': ['diagnostics', 'searchLogs'],
  'diagnostics.health': ['diagnostics', 'getSystemHealth'],
  'diagnostics.errors': ['diagnostics', 'diagnoseErrors']
};

let handler;
let logRequests;

/** Replace the operation's route method with `answer(req, res)`. */
function stubRoute(operation, answer = (_req, res) => res.json({ success: true, data: null })) {
  const [category, method] = OPERATIONS[operation];
  const stub = jest.fn(answer);
  handler.handlers[category] = { [method]: stub };
  return stub;
}

/** A request each operation's validator accepts. */
function request(type, over = {}) {
  return {
    type,
    requestId: 'req1',
    params: { query: { query: 'orc', pattern: 'orc' }, params: { id: ID } },
    body: { formula: '1d20' },
    ...over
  };
}

beforeEach(() => {
  logRequests = false;
  global.game = {
    user: gm,
    version: '14.369',
    system: { version: '6.0.6' },
    world: { id: 'waterdeep' },
    modules: new Map([['foundryvtt-local-rest-api', { version: '3.0.0' }]]),
    actors: new Map([[ID, { id: ID }]]),
    items: new Map(),
    scenes: new Map(),
    settings: { get: jest.fn((_module, key) => (key === 'log-requests' ? logRequests : '')) }
  };
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  handler = new SocketMessageHandler();
  handler.authenticate = jest.fn(async (message) => message);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('routing', () => {
  test('covers every operation that has a validator', () => {
    expect(Object.keys(OPERATIONS).sort()).toEqual(Object.keys(handler.validators).sort());
  });

  test.each(Object.keys(OPERATIONS))('%s reaches its route and answers with it', async (type) => {
    const answer = { success: true, data: { from: type } };
    const route = stubRoute(type, (_req, res) => res.json(answer));

    const response = await handler.handleMessage(request(type));

    expect(response).toMatchObject({ requestId: 'req1', success: true, v13: true });
    expect(response.result.data).toEqual(answer.data);
    expect(response.data).toBe(response.result);
    expect(route).toHaveBeenCalledTimes(1);
    expect(route.mock.calls[0][0].user).toBe(gm);
  });

  test('a search passes the validated query on', async () => {
    const route = stubRoute('actors.search');
    await handler.handleMessage(request('actors.search', { query: { limit: '7' } }));
    expect(route.mock.calls[0][0].query).toMatchObject({ query: 'orc', limit: 7 });
  });

  test('a get passes the id on', async () => {
    const route = stubRoute('items.get');
    await handler.handleMessage(request('items.get'));
    expect(route.mock.calls[0][0].params.id).toBe(ID);
  });

  test('dice.roll passes the validated body on', async () => {
    const route = stubRoute('dice.roll');
    await handler.handleMessage(request('dice.roll', { body: { formula: ' 1d20 ', evil: 1 } }));
    const { body } = route.mock.calls[0][0];
    expect(body.formula.trim()).toBe('1d20');
    expect(body).not.toHaveProperty('evil');
  });

  test.each(['scenes.current', 'world.info', 'diagnostics.health'])(
    '%s passes nothing the caller sent',
    async (type) => {
      const route = stubRoute(type);
      await handler.handleMessage(request(type));
      expect(route.mock.calls[0][0]).toMatchObject({ query: {}, params: {} });
    }
  );

  test.each(['actors', 'items', 'dice', 'scenes', 'world', 'diagnostics', 'compendium'])(
    '%s refuses an unknown action',
    async (category) => {
      await expect(handler.routeMessage(`${category}.drop`, {}, {}, gm)).rejects.toThrow(
        `Unknown ${category} action: drop`
      );
    }
  );

  test.each([
    ['actors.get', 'Actor ID required'],
    ['items.get', 'Item ID required'],
    ['scenes.get', 'Scene ID required']
  ])('%s needs an id', async (type, message) => {
    await expect(handler.routeMessage(type, {}, {}, gm)).rejects.toThrow(message);
  });

  test.each([
    ['actors', 'Invalid message type format: actors'],
    ['.search', 'Invalid message type format: .search'],
    ['macros.run', 'Unknown API category: macros']
  ])('routeMessage refuses %s', async (type, message) => {
    await expect(handler.routeMessage(type, {}, {}, gm)).rejects.toThrow(message);
  });
});

describe('mapEndpointToType', () => {
  test.each([
    ['/api/actors', {}, 'actors.search'],
    ['/api/actors/x', { id: 'x' }, 'actors.get'],
    ['/api/items', {}, 'items.search'],
    ['/api/items/x', { id: 'x' }, 'items.get'],
    ['/api/scenes', {}, 'scenes.search'],
    ['/api/scenes/x', { id: 'x' }, 'scenes.get'],
    ['/api/scenes/current', {}, 'scenes.current'],
    ['/api/world', {}, 'world.info'],
    ['/api/dice/roll', {}, 'dice.roll'],
    ['/api/dice', {}, null],
    ['/api/diagnostics', {}, 'diagnostics.health'],
    ['/api/diagnostics/logs', {}, 'diagnostics.logs'],
    ['/api/compendium/search', {}, 'compendium.search'],
    ['/api/compendium', {}, null],
    ['/api/macros', {}, null]
  ])('%s with %j is %s', (endpoint, params, type) => {
    expect(handler.mapEndpointToType(endpoint, params)).toBe(type);
  });

  test('is used when the request has an endpoint instead of a type', async () => {
    const route = stubRoute('world.info');
    await handler.handleMessage(request(undefined, { endpoint: '/api/world' }));
    expect(route).toHaveBeenCalledTimes(1);
  });
});

describe('refusals and failures', () => {
  test('status needs no key and names the versions', async () => {
    const response = await handler.handleMessage({ type: 'status', requestId: 'req1' });
    expect(handler.authenticate).not.toHaveBeenCalled();
    expect(response.data).toEqual({
      status: 'ok',
      module: 'foundryvtt-local-rest-api',
      version: '3.0.0',
      foundry: '14.369',
      system: '6.0.6',
      world: 'waterdeep',
      v13Features: true,
      querySystemEnabled: false
    });
  });

  test.each([
    [{}, 'Valid API key required'],
    [{ auth: { apiKey: 'plain' } }, expect.stringContaining('update the bridge')]
  ])('a message that fails authentication (%j) is Unauthorized', async (over, message) => {
    const route = stubRoute('world.info');
    handler.authenticate.mockResolvedValue(null);
    const response = await handler.handleMessage(request('world.info', over), 'sender1');
    expect(response).toMatchObject({ success: false, error: 'Unauthorized', message });
    expect(handler.authenticate).toHaveBeenCalledWith(expect.anything(), 'sender1');
    expect(route).not.toHaveBeenCalled();
  });

  test.each([
    ['a type', { type: undefined }],
    ['a request id', { requestId: undefined }]
  ])('a request without %s is invalid', async (_name, over) => {
    const response = await handler.handleMessage(request('world.info', over));
    expect(response).toMatchObject({ success: false, error: 'Invalid Request' });
  });

  test.each(['actors.delete', 'constructor', 'toString'])(
    '%s is not an operation',
    async (type) => {
      const response = await handler.handleMessage(request(type));
      expect(response).toMatchObject({
        error: 'Validation Error',
        message: `Unknown operation: ${type}`
      });
    }
  );

  test('tolerates null params', async () => {
    stubRoute('actors.search');
    const response = await handler.handleMessage(request('actors.search', { params: null }));
    expect(response.success).toBe(true);
  });

  test.each([
    [404, { message: 'No such scene' }, 'Internal Server Error', 'No such scene'],
    [500, undefined, 'Internal Server Error', 'HTTP 500'],
    [400, { error: 'Validation Error', message: 'Bad' }, 'Validation Error', 'Bad']
  ])('a route answering %i with %j', async (status, body, error, message) => {
    stubRoute('world.info', (_req, res) => res.status(status).json(body));
    const response = await handler.handleMessage(request('world.info'));
    expect(response).toMatchObject({ requestId: 'req1', success: false, error, message });
  });

  test('a player may not read the logs', async () => {
    game.user = player;
    const route = stubRoute('diagnostics.logs');
    const response = await handler.handleMessage(request('diagnostics.logs'));
    expect(response).toMatchObject({
      error: 'Forbidden',
      message: "Operation 'diagnostics.logs' requires Assistant GM role or higher"
    });
    expect(route).not.toHaveBeenCalled();
  });

  test('a user without a role may not roll dice', async () => {
    game.user = { ...player, role: 0 };
    const route = stubRoute('dice.roll');
    const response = await handler.handleMessage(request('dice.roll'));
    expect(response).toMatchObject({
      error: 'Forbidden',
      message: 'Insufficient permissions to roll dice'
    });
    expect(route).not.toHaveBeenCalled();
  });
});

describe('request log', () => {
  const lines = () => console.log.mock.calls.map(([line]) => line);

  test('is off unless the setting is on', async () => {
    stubRoute('world.info');
    await handler.handleMessage(request('world.info'));
    expect(lines()).toEqual([]);
  });

  test('names the operation, the user and the outcome', async () => {
    logRequests = true;
    stubRoute('world.info');
    await handler.handleMessage(request('world.info'));
    game.user = player;
    await handler.handleMessage(request('diagnostics.logs'));
    handler.authenticate.mockResolvedValue(null);
    game.user = null;
    await handler.handleMessage(request('world.info'));
    expect(lines()).toEqual([
      'Foundry Local REST API | world.info [Mestari:Game Master] (authenticated)',
      'Foundry Local REST API | diagnostics.logs [Pelaaja:Player] (unauthorized) - Permission denied',
      'Foundry Local REST API | world.info [anonymous] (unauthorized)'
    ]);
  });
});
