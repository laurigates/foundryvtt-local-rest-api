/**
 * What enters the diagnostics log buffer, when, and what health makes of it
 * (#20, #44).
 */

import { FoundryLocalRestAPI } from '../../scripts/rest-api.js';
import { DiagnosticsAPI } from '../../scripts/routes/diagnostics.js';

function get(api, method, query = {}) {
  let body;
  api[method]({ query }, { json: (data) => (body = data), status: () => ({ json: () => {} }) });
  return body.data;
}

describe('log capture', () => {
  const realConsole = { ...console };
  let api;
  let hooks;

  beforeEach(() => {
    for (const level of ['log', 'warn', 'error', 'info']) console[level] = jest.fn();
    hooks = {};
    Hooks.on.mockImplementation((name, handler) => {
      hooks[name] = handler;
      return name;
    });
    Hooks.off.mockImplementation((name) => delete hooks[name]);
    api = new DiagnosticsAPI();
  });
  afterEach(() => {
    api.stopLogCapture();
    Object.assign(console, realConsole);
    Hooks.on.mockReset();
    Hooks.off.mockReset();
  });

  const messages = () => api.logBuffer.map(({ level, message }) => `${level} ${message}`);

  test('leaves the console alone until started, and gives it back when stopped', () => {
    const { log } = console;
    api.startLogCapture();
    expect(console.log).not.toBe(log);
    console.log('captured', 1);
    expect(log).toHaveBeenCalledWith('captured', 1);
    api.stopLogCapture();
    expect(console.log).toBe(log);
    console.log('not captured');

    expect(messages()).toEqual(['log captured 1']);
    expect(hooks).toEqual({});
  });

  test('starting twice captures each message once', () => {
    api.startLogCapture();
    api.startLogCapture();
    console.warn('once');
    expect(messages()).toEqual(['warn once']);
  });

  test('a wrapper another package put on top survives, and ours goes quiet', () => {
    api.startLogCapture();
    const ours = console.log;
    const theirs = (...args) => ours(...args);
    console.log = theirs;
    api.stopLogCapture();
    expect(console.log).toBe(theirs);
    console.log('late');
    expect(api.logBuffer).toEqual([]);
  });

  test('records errors by name and message instead of {} (#44)', () => {
    api.startLogCapture();
    const error = new TypeError('no such thing');
    console.warn(error);
    expect(messages()).toEqual(['warn TypeError: no such thing']);
    expect(api.logBuffer[0].stack).toBe(error.stack);
  });

  test.each([
    ['one string', ['x'.repeat(50000)]],
    ['many arguments', Array(20).fill('x'.repeat(5000))],
    ['an error, whose stack repeats its message', [new Error('x'.repeat(50000))]],
    ['an object', [{ text: 'x'.repeat(50000) }]]
  ])('keeps at most 10000 characters of %s', (_what, args) => {
    api.startLogCapture();
    console.warn(...args);
    expect(api.logBuffer[0].message).toHaveLength(10000);
    expect((api.logBuffer[0].stack ?? '').length).toBeLessThanOrEqual(10000);
  });

  test('never throws into the code that logged', () => {
    api.startLogCapture();
    const circular = {};
    circular.self = circular;
    expect(() => console.log(circular, Object.create(null), 1n, undefined)).not.toThrow();
    expect(messages()).toEqual(['log [object Object] {} 1 undefined']);
  });

  test('records uncaught errors and errors Foundry caught in a hook', () => {
    api.startLogCapture();
    window.dispatchEvent(
      new ErrorEvent('error', { message: 'uncaught', error: new Error('uncaught') })
    );
    hooks.error('Hooks.onReady', new Error('broken module'), {});
    expect(messages()).toEqual(['error uncaught', 'error Hooks.onReady: broken module']);
  });

  describe('health', () => {
    const savedGame = global.game;
    beforeEach(() => {
      global.game = {
        version: '14.369',
        system: { version: '6.0.6' },
        world: { id: 'w' },
        users: Object.assign([], { size: 0 }),
        modules: new Map()
      };
      api.startLogCapture();
    });
    afterEach(() => {
      global.game = savedGame;
    });

    test("other packages' errors are counted but do not make it critical (#20)", () => {
      for (let i = 0; i < 20; i++) {
        const error = new Error('theirs');
        error.stack = 'Error: theirs\n at http://x/modules/other/main.js:1:1';
        console.error(error);
        console.warn('deprecated');
      }
      const health = get(api, 'getSystemHealth');
      expect(health.logs).toMatchObject({
        recentErrors: 20,
        recentWarnings: 20,
        ownErrors: 0,
        ownWarnings: 0
      });
      expect(health.status).toBe('healthy');
    });

    test("the module's own errors count, by message or by stack", () => {
      console.error('Foundry Local REST API | Error getting actor:', new Error('a'));
      const error = new Error('b');
      error.stack =
        'Error: b\n at http://x/modules/foundryvtt-local-rest-api/scripts/routes/actors.js:1:1';
      console.error(error);
      expect(get(api, 'getSystemHealth')).toMatchObject({
        status: 'warning',
        logs: { ownErrors: 2 }
      });
    });

    test('a plain console.error elsewhere is not ours, though the capture is in its stack', () => {
      const RealError = global.Error;
      const spy = jest.spyOn(global, 'Error').mockImplementation(function (message) {
        const error = new RealError(message);
        const base = 'http://x/modules/foundryvtt-local-rest-api/scripts';
        error.stack = `Error\n at ${base}/routes/diagnostics.js:1:1\n at ${base}/console-capture.js:1:1\n at http://x/modules/other/main.js:1:1`;
        return error;
      });
      api.captureLogEntry('error', ['theirs']);
      spy.mockRestore();
      expect(get(api, 'getSystemHealth').logs).toMatchObject({ recentErrors: 1, ownErrors: 0 });
    });

    test('its counts equal what the logs route returns for the level (#44)', () => {
      for (let i = 0; i < 4; i++) console.error(`error ${i}`);
      for (let i = 0; i < 14; i++) console.warn(`warning ${i}`);
      for (let i = 0; i < 400; i++) console.log(`later ${i}`);
      const { logs } = get(api, 'getSystemHealth');
      expect(get(api, 'getRecentLogs', { level: 'error' }).total).toBe(logs.recentErrors);
      expect(get(api, 'getRecentLogs', { level: 'warn' }).total).toBe(logs.recentWarnings);
      expect(logs).toMatchObject({ recentErrors: 4, recentWarnings: 14 });
    });
  });
});

describe('who captures', () => {
  const saved = { user: game.user, userId: game.userId, data: game.data };
  let enabled;
  let module;

  beforeEach(() => {
    enabled = true;
    game.settings.get.mockImplementation(() => enabled);
    global.CONST = { USER_ROLES: { ASSISTANT: 3 } };
    module = new FoundryLocalRestAPI();
  });
  afterEach(() => {
    Object.assign(game, saved);
    delete global.CONST;
    game.settings.get.mockReset();
  });

  test.each([
    ['a Gamemaster', { isGM: true }, true],
    ['a player', { isGM: false }, false]
  ])('%s', (_who, user, expected) => {
    game.user = user;
    expect(module.wantsLogCapture()).toBe(expected);
    enabled = false;
    expect(module.wantsLogCapture()).toBe(false);
  });

  test('before game.user exists, the role comes from the world data', () => {
    game.user = null;
    game.userId = 'u1';
    game.data = { users: [{ _id: 'u1', role: 4 }] };
    expect(module.wantsLogCapture()).toBe(true);
    game.data = { users: [{ _id: 'u1', role: 1 }] };
    expect(module.wantsLogCapture()).toBe(false);
  });

  test.each([
    ['the user turns out to be a player', { isGM: false }, null],
    ['the API was switched off since init', { isGM: true, can: () => false }, false],
    ['the handlers were enabled before the role was known', { isGM: false }, true]
  ])('ready stops the capture when %s', async (_why, user, enabledAtReady) => {
    const { diagnostics } = module.socketHandler.handlers;
    game.user = null;
    game.data = {};
    if (enabledAtReady) module.enableSocketHandlers();
    else diagnostics.startLogCapture();
    expect(diagnostics.stopCapture).not.toBeNull();
    game.user = user;
    enabled = enabledAtReady !== false;
    await module.onReady();
    expect(diagnostics.stopCapture).toBeNull();
  });

  test('disabling the API stops the capture', () => {
    const { diagnostics } = module.socketHandler.handlers;
    game.user = { isGM: true };
    module.enableSocketHandlers();
    expect(diagnostics.stopCapture).not.toBeNull();
    module.disableSocketHandlers();
    expect(diagnostics.stopCapture).toBeNull();
  });
});
