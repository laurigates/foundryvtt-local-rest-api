/**
 * Input validators for items.*, scenes.*, world.* and diagnostics.* (#47).
 *
 * ADR-0006 Decision 1: every named operation has its own validator, and an
 * unknown name is an error. These tests drive SocketMessageHandler with the
 * bridge's request shape and stub each route method, so they assert what the
 * route receives (or that it is never called) rather than the route's output.
 */

import { SocketMessageHandler } from '../../scripts/socket-handler.js';
import { ValidationSchemas } from '../../scripts/validation/schemas.js';

const API_KEY = 'test-api-key';

function bridgeRequest(type, { query = {}, params = {}, body = null } = {}) {
  return {
    type,
    requestId: `req_${type}`,
    auth: { apiKey: API_KEY },
    params: { query, params },
    body
  };
}

const ROUTES = {
  items: ['searchItems', 'getItem'],
  scenes: ['searchScenes', 'getScene', 'getCurrentScene'],
  world: ['getWorldInfo'],
  diagnostics: ['getRecentLogs', 'searchLogs', 'getSystemHealth', 'diagnoseErrors']
};

describe('SocketMessageHandler input validators (#47)', () => {
  let handler;
  let seen;

  beforeEach(() => {
    global.game = {
      user: { id: 'gm123', name: 'GM', role: 4, isGM: true },
      actors: new Map(),
      items: new Map(),
      settings: { get: jest.fn().mockReturnValue(false) }
    };
    handler = new SocketMessageHandler();
    handler.authenticate = async (message) => message;

    // Record the request each route receives and answer with a stub.
    seen = {};
    for (const [category, methods] of Object.entries(ROUTES)) {
      for (const method of methods) {
        jest.spyOn(handler.handlers[category], method).mockImplementation((req, res) => {
          seen[method] = { query: req.query, params: req.params };
          res.json({ success: true, data: { stub: method } });
        });
      }
    }
  });

  async function expectRejected(type, request, method) {
    const response = await handler.handleMessage(bridgeRequest(type, request));
    expect(response.success).toBe(false);
    expect(response.error).toBe('Validation Error');
    expect(handler.handlers[type.split('.')[0]][method]).not.toHaveBeenCalled();
    return response;
  }

  async function expectRouted(type, request, method) {
    const response = await handler.handleMessage(bridgeRequest(type, request));
    expect(response.success).toBe(true);
    expect(response.data.data.stub).toBe(method);
    return seen[method];
  }

  describe('items.search', () => {
    test('passes typed, known fields and drops the rest', async () => {
      const req = await expectRouted(
        'items.search',
        { query: { query: 'sword', type: 'weapon', rarity: 'veryRare', limit: '20', x: 'y' } },
        'searchItems'
      );
      expect(req.query).toEqual({ query: 'sword', type: 'weapon', rarity: 'veryRare', limit: 20 });
    });

    test('accepts item types outside the old enum (dnd5e container, feat)', async () => {
      const req = await expectRouted(
        'items.search',
        { query: { type: 'container' } },
        'searchItems'
      );
      expect(req.query.type).toBe('container');
    });

    test.each([
      [{ limit: '0' }],
      [{ limit: '101' }],
      [{ type: '../weapon' }],
      [{ rarity: 'rare; DROP' }],
      [{ query: '<script>x</script>' }]
    ])('rejects %j', async (query) => {
      await expectRejected('items.search', { query }, 'searchItems');
    });
  });

  describe.each([
    ['items.get', 'getItem'],
    ['scenes.get', 'getScene']
  ])('%s', (type, method) => {
    test('passes a well-formed id from the route params', async () => {
      const req = await expectRouted(type, { params: { id: 'abc0000000000001' } }, method);
      expect(req.params).toEqual({ id: 'abc0000000000001' });
    });

    test.each([[{}], [{ id: '../etc' }], [{ id: 'a b' }]])('rejects params %j', async (params) => {
      await expectRejected(type, { params }, method);
    });
  });

  describe('scenes.search', () => {
    test('passes query and a numeric limit, drops the rest', async () => {
      const req = await expectRouted(
        'scenes.search',
        { query: { query: 'tavern', limit: '5', type: 'npc' } },
        'searchScenes'
      );
      expect(req.query).toEqual({ query: 'tavern', limit: 5 });
    });

    test.each([[{ limit: '0' }], [{ limit: 'many' }], [{ query: 'x'.repeat(101) }]])(
      'rejects %j',
      async (query) => {
        await expectRejected('scenes.search', { query }, 'searchScenes');
      }
    );
  });

  describe.each([
    ['scenes.current', 'getCurrentScene'],
    ['world.info', 'getWorldInfo'],
    ['diagnostics.health', 'getSystemHealth']
  ])('%s takes no input', (type, method) => {
    test('does not forward caller-supplied query or params', async () => {
      const req = await expectRouted(
        type,
        { query: { anything: '1' }, params: { id: 'x' } },
        method
      );
      expect(req.query).toEqual({});
      expect(req.params).toEqual({});
    });
  });

  describe('diagnostics.logs', () => {
    test('passes typed, known fields and drops the rest', async () => {
      const since = '2026-11-28T12:00:00.000Z';
      const req = await expectRouted(
        'diagnostics.logs',
        {
          query: {
            lines: '25',
            level: 'error',
            since,
            source: 'module',
            includeStack: 'true',
            x: 'y'
          }
        },
        'getRecentLogs'
      );
      expect(req.query).toEqual({
        lines: 25,
        level: 'error',
        since,
        source: 'module',
        includeStack: true
      });
    });

    test.each([
      [{ lines: '0' }],
      [{ lines: '1001' }],
      [{ level: 'debug' }],
      [{ source: 'elsewhere' }],
      [{ since: 'yesterday-ish' }],
      [{ includeStack: 'maybe' }]
    ])('rejects %j', async (query) => {
      await expectRejected('diagnostics.logs', { query }, 'getRecentLogs');
    });
  });

  describe('diagnostics.search', () => {
    test('passes the pattern and typed options', async () => {
      const req = await expectRouted(
        'diagnostics.search',
        {
          query: {
            pattern: 'Type(Error)?|warn',
            timeframe: '600',
            level: 'warn',
            caseSensitive: 'false'
          }
        },
        'searchLogs'
      );
      expect(req.query).toEqual({
        pattern: 'Type(Error)?|warn',
        timeframe: 600,
        level: 'warn',
        caseSensitive: false
      });
    });

    test.each([
      [{}],
      [{ pattern: '' }],
      [{ pattern: '(' }],
      [{ pattern: 'a'.repeat(101) }],
      [{ pattern: 'x', timeframe: '-1' }]
    ])('rejects %j', async (query) => {
      await expectRejected('diagnostics.search', { query }, 'searchLogs');
    });
  });

  describe('diagnostics.errors', () => {
    test('passes a numeric timeframe', async () => {
      const req = await expectRouted(
        'diagnostics.errors',
        { query: { timeframe: '7200', lines: '5' } },
        'diagnoseErrors'
      );
      expect(req.query).toEqual({ timeframe: 7200 });
    });

    test.each([[{ timeframe: '0' }], [{ timeframe: 'soon' }]])('rejects %j', async (query) => {
      await expectRejected('diagnostics.errors', { query }, 'diagnoseErrors');
    });
  });

  describe('unknown operations', () => {
    test.each([
      'journals.search',
      'items.delete',
      'world.update',
      'diagnostics.purge',
      'constructor',
      'toString'
    ])('%s is a validation error naming the operation', async (type) => {
      const response = await handler.handleMessage(bridgeRequest(type));
      expect(response.success).toBe(false);
      expect(response.error).toBe('Validation Error');
      expect(response.message).toBe(`Unknown operation: ${type}`);
    });
  });
});

describe('ValidationSchemas.validateNumber is strict (#50)', () => {
  const schemas = new ValidationSchemas();

  test.each([
    '20abc',
    '1e9',
    '5.9',
    ' 20',
    '+5',
    '',
    '0x10',
    5.9,
    Number.NaN,
    Number.POSITIVE_INFINITY
  ])('rejects %p', (value) => {
    expect(schemas.validateNumber(value, 'n', 0, 1e9).valid).toBe(false);
  });

  test.each([
    ['20', 20],
    ['-3', -3],
    [7, 7]
  ])('accepts %p as %p', (value, expected) => {
    expect(schemas.validateNumber(value, 'n', -10, 1e9)).toEqual({ valid: true, value: expected });
  });

  test('a partly numeric limit is a Validation Error through the handler', async () => {
    global.game = {
      user: { id: 'gm123', name: 'GM', role: 4, isGM: true },
      actors: new Map(),
      items: new Map(),
      settings: { get: jest.fn().mockReturnValue(false) }
    };
    const handler = new SocketMessageHandler();
    handler.authenticate = async (message) => message;

    const response = await handler.handleMessage(
      bridgeRequest('items.search', { query: { limit: '20abc' } })
    );
    expect(response.error).toBe('Validation Error');
  });
});

describe('validateNumber keeps its NaN and Infinity messages', () => {
  const schemas = new ValidationSchemas();

  test.each([
    [Number.NaN, 'n must be a valid number'],
    [Number.POSITIVE_INFINITY, 'n must be finite']
  ])('%p', (value, error) => {
    expect(schemas.validateNumber(value, 'n', 0, 10)).toEqual({ valid: false, error });
  });
});
