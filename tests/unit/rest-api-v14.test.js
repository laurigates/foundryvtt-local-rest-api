/**
 * Module entry point on v14: AppV2 settings menu and the module socket
 * listener. ApplicationV2 / HandlebarsApplicationMixin are doubles written
 * from the public API (static DEFAULT_OPTIONS, PARTS, _prepareContext,
 * actions called with `this` bound to the app).
 */

import { createApiConfigApp } from '../../scripts/api-config-app.js';
import { canVerifyRequests } from '../../scripts/auth.js';
import { FoundryLocalRestAPI } from '../../scripts/rest-api.js';
import { SOCKET_NAME } from '../../scripts/socket-routing.js';

// jsdom has no crypto.subtle; auth.test.js covers the real thing in Node
jest.mock('../../scripts/auth.js', () => ({
  ...jest.requireActual('../../scripts/auth.js'),
  canVerifyRequests: jest.fn()
}));

class FakeApplicationV2 {
  render() {
    return this;
  }
}
const FakeMixin = (Base) => class extends Base {};

describe('createApiConfigApp (AppV2)', () => {
  const confirm = jest.fn();
  const App = createApiConfigApp({
    ApplicationV2: FakeApplicationV2,
    HandlebarsApplicationMixin: FakeMixin,
    DialogV2: { confirm }
  });

  test('extends the ApplicationV2 passed in, not AppV1 FormApplication', () => {
    expect(new App()).toBeInstanceOf(FakeApplicationV2);
    expect(Object.getPrototypeOf(App.prototype)).not.toBe(global.FormApplication?.prototype);
  });

  test('declares the template part and the three button actions', () => {
    expect(App.PARTS.form.template).toBe(
      'modules/foundryvtt-local-rest-api/templates/api-config.hbs'
    );
    expect(App.DEFAULT_OPTIONS.window.title).toBe('foundryvtt-local-rest-api.config.title');
    expect(Object.keys(App.DEFAULT_OPTIONS.actions).sort()).toEqual([
      'copyApiKey',
      'regenerateApiKey',
      'testConnection'
    ]);
    for (const handler of Object.values(App.DEFAULT_OPTIONS.actions)) {
      expect(typeof handler).toBe('function');
    }
  });

  describe('API key', () => {
    let settings;
    let app;

    beforeEach(() => {
      settings = { 'enable-api': true, 'api-key-verifier': 'stored-verifier' };
      game.settings.get.mockImplementation((_mod, key) => settings[key]);
      canVerifyRequests.mockReturnValue(true);
      confirm.mockResolvedValue(true);
      ui.notifications.info.mockClear();
      app = new App();
      app.render = jest.fn();
      window.foundryLocalRestAPI = { generateApiKey: jest.fn(async () => 'fresh-key') };
    });
    afterEach(() => {
      delete window.foundryLocalRestAPI;
    });

    const regenerate = () => App.DEFAULT_OPTIONS.actions.regenerateApiKey.call(app);

    test('the window cannot show a stored key, only that one is set', async () => {
      const context = await app._prepareContext({});
      expect(context).toMatchObject({
        newApiKey: null,
        hasApiKey: true,
        isEnabled: true,
        socketNamespace: SOCKET_NAME
      });
      expect(JSON.stringify(context)).not.toContain('stored-verifier');
    });

    test('Regenerate renders after the new key is stored, and shows it (#20)', async () => {
      let store;
      window.foundryLocalRestAPI.generateApiKey = () => new Promise((resolve) => (store = resolve));
      const done = regenerate();
      await new Promise((resolve) => setTimeout(resolve));
      expect(app.render).not.toHaveBeenCalled();

      store('fresh-key');
      await done;
      expect(app.render).toHaveBeenCalledTimes(1);
      expect((await app._prepareContext({})).newApiKey).toBe('fresh-key');
      expect((await new App()._prepareContext({})).newApiKey).toBeNull();
    });

    test('declining the confirmation keeps the key', async () => {
      confirm.mockResolvedValue(false);
      await regenerate();
      expect(window.foundryLocalRestAPI.generateApiKey).not.toHaveBeenCalled();
    });

    test('the first key needs no confirmation', async () => {
      settings['api-key-verifier'] = '';
      confirm.mockClear();
      await regenerate();
      expect(confirm).not.toHaveBeenCalled();
      expect(app.newApiKey).toBe('fresh-key');
    });

    test('says so when the page is not a secure context', async () => {
      canVerifyRequests.mockReturnValue(false);
      await regenerate();
      expect(window.foundryLocalRestAPI.generateApiKey).not.toHaveBeenCalled();
      expect(ui.notifications.error).toHaveBeenCalledWith(
        'foundryvtt-local-rest-api.notifications.insecure-context'
      );
    });
  });
});

describe('FoundryLocalRestAPI API key storage (ADR-0008)', () => {
  let api;
  let settings;
  let savedUsers;
  let savedUser;

  beforeEach(() => {
    settings = { 'enable-api': false, 'api-key': '', 'api-key-verifier': '' };
    game.settings.get.mockImplementation((_mod, key) => settings[key]);
    game.settings.set.mockReset();
    game.settings.set.mockImplementation(async (_mod, key, value) => {
      settings[key] = value;
    });
    savedUsers = game.users;
    savedUser = game.user;
    game.user = { isGM: true, can: (permission) => permission === 'SETTINGS_MODIFY' };
    game.users = [];
    ui.notifications.warn.mockClear();
    ui.notifications.error.mockClear();
    canVerifyRequests.mockReturnValue(true);
    api = new FoundryLocalRestAPI();
    api.socketHandler.authManager.generateApiKey = () => 'plain-key';
    api.socketHandler.authManager.deriveVerifier = async (key) => `verifier-of-${key}`;
  });
  afterEach(() => {
    game.users = savedUsers;
    game.user = savedUser;
    game.settings.get.mockReset();
    game.settings.set.mockReset();
  });

  test('a new key is returned to the caller; only its verifier is stored', async () => {
    const log = jest.spyOn(console, 'log');
    expect(await api.generateApiKey()).toBe('plain-key');
    expect(game.settings.set.mock.calls).toEqual([
      ['foundryvtt-local-rest-api', 'api-key-verifier', 'verifier-of-plain-key']
    ]);
    expect(api.socketHandler.authManager.verifier).toBe('verifier-of-plain-key');
    expect(JSON.stringify(log.mock.calls)).not.toContain('plain-key');
    log.mockRestore();
  });

  test('a plain-text key from 2.x is replaced by its verifier and the GM is told', async () => {
    settings['api-key'] = 'old-key';
    await api.onReady();
    expect(settings).toMatchObject({ 'api-key': '', 'api-key-verifier': 'verifier-of-old-key' });
    expect(api.socketHandler.authManager.verifier).toBe('verifier-of-old-key');
    expect(ui.notifications.warn).toHaveBeenCalledWith(
      'foundryvtt-local-rest-api.notifications.api-key-migrated',
      { permanent: true }
    );
  });

  test('migrates in any GM browser, also while the bridge is the active GM', async () => {
    settings['api-key'] = 'old-key';
    game.users = Object.assign([], { activeGM: { isSelf: false } });
    await api.onReady();
    expect(settings).toMatchObject({ 'api-key': '', 'api-key-verifier': 'verifier-of-old-key' });
  });

  test('an existing verifier is never replaced by the exposed key', async () => {
    // The old key could not be emptied, and the GM has generated a new one since
    settings['api-key'] = 'old-key';
    settings['api-key-verifier'] = 'verifier-of-new-key';
    canVerifyRequests.mockReturnValue(false); // emptying it needs no crypto
    await api.onReady();
    expect(settings).toMatchObject({ 'api-key': '', 'api-key-verifier': 'verifier-of-new-key' });
    expect(ui.notifications.warn).not.toHaveBeenCalled();
  });

  test('a key generated elsewhere during the conversion is not replaced', async () => {
    settings['api-key'] = 'old-key';
    api.socketHandler.authManager.deriveVerifier = async () => {
      settings['api-key-verifier'] = 'verifier-of-new-key'; // another GM, meanwhile
      return 'verifier-of-old-key';
    };
    await api.onReady();
    expect(settings).toMatchObject({ 'api-key': '', 'api-key-verifier': 'verifier-of-new-key' });
  });

  test('generating a key also empties an old plain-text one', async () => {
    settings['api-key'] = 'old-key';
    await api.generateApiKey();
    expect(settings).toMatchObject({ 'api-key': '', 'api-key-verifier': 'verifier-of-plain-key' });
  });

  test('a new key is still returned when the old one cannot be emptied', async () => {
    settings['api-key'] = 'old-key';
    const store = game.settings.set.getMockImplementation();
    game.settings.set.mockImplementation(async (mod, key, value) => {
      if (key === 'api-key') throw new Error('connection lost');
      return store(mod, key, value);
    });
    const log = jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await api.generateApiKey()).toBe('plain-key');
    expect(api.socketHandler.authManager.verifier).toBe('verifier-of-plain-key');
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });

  test('keys left in user flags by 2.x are removed', async () => {
    const user = (flags) => ({ flags, unsetFlag: jest.fn(async () => {}) });
    const withKey = user({ 'foundryvtt-local-rest-api': { apiKey: 'k', apiKeyCreated: 1 } });
    const refused = user({ 'foundryvtt-local-rest-api': { apiKey: 'k' } });
    refused.unsetFlag.mockRejectedValue(new Error('lacks permission'));
    const without = user({});
    const log = jest.spyOn(console, 'warn').mockImplementation(() => {});
    game.users = [refused, withKey, without];
    await api.onReady();
    expect(withKey.unsetFlag.mock.calls).toEqual([
      ['foundryvtt-local-rest-api', 'apiKey'],
      ['foundryvtt-local-rest-api', 'apiKeyCreated']
    ]);
    expect(without.unsetFlag).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });

  test.each([
    ['a player', { isGM: false, can: () => true }],
    ['a GM who may not change settings', { isGM: true, can: () => false }]
  ])('%s changes no settings', async (_who, user) => {
    settings['api-key'] = 'old-key';
    settings['api-key-verifier'] = 'v';
    game.user = user;
    await api.onReady();
    expect(game.settings.set).not.toHaveBeenCalled();
    expect(api.socketHandler.authManager.verifier).toBe('v');
  });

  test('no key is generated unasked; an enabled API without one warns the GM', async () => {
    settings['enable-api'] = true;
    await api.onReady();
    expect(game.settings.set).not.toHaveBeenCalled();
    expect(ui.notifications.warn).toHaveBeenCalledWith(
      'foundryvtt-local-rest-api.notifications.api-key-missing'
    );
  });

  test('an insecure context leaves the settings alone and is reported', async () => {
    settings['enable-api'] = true;
    settings['api-key'] = 'old-key';
    canVerifyRequests.mockReturnValue(false);
    await api.onReady();
    expect(game.settings.set).not.toHaveBeenCalled();
    expect(ui.notifications.error).toHaveBeenCalledWith(
      'foundryvtt-local-rest-api.notifications.insecure-context',
      { permanent: true }
    );
  });
});

describe('FoundryLocalRestAPI socket listener', () => {
  const bridgeId = 'aaaaBridgeUser01';
  let api;
  let savedUsers;

  function usersWhereSelfIsDesignated(isSelf) {
    return {
      getDesignatedUser: jest.fn((condition) => {
        const gm = { id: 'zzzzGamemaster01', role: 4, active: true, isGM: true, isSelf };
        return condition(gm) ? gm : null;
      })
    };
  }

  beforeEach(() => {
    savedUsers = game.users;
    game.socket.emit.mockClear();
    game.socket.on.mockClear();
    api = new FoundryLocalRestAPI();
    api.socketHandler.handleMessage = jest.fn(async (data) => ({
      requestId: data.requestId,
      success: true,
      data: {}
    }));
  });

  afterEach(() => {
    game.users = savedUsers;
  });

  test('registers one listener on the module event', () => {
    api.setupSocketHandlers();
    const events = game.socket.on.mock.calls.map(([event]) => event);
    expect(events).toEqual([SOCKET_NAME]);
  });

  test('the designated GM answers on the same event, flagged, to the sender only', async () => {
    game.users = usersWhereSelfIsDesignated(true);
    await api.onSocketMessage({ type: 'world.info', requestId: 'r1' }, bridgeId);

    expect(api.socketHandler.handleMessage).toHaveBeenCalledTimes(1);
    // The signature check needs the sender Foundry's server reported
    expect(api.socketHandler.handleMessage).toHaveBeenCalledWith(expect.anything(), bridgeId);
    expect(game.socket.emit).toHaveBeenCalledWith(
      SOCKET_NAME,
      expect.objectContaining({ requestId: 'r1', success: true, isResponse: true }),
      { recipients: [bridgeId] }
    );
    expect(game.socket.emit.mock.calls.some(([event]) => event.endsWith('.response'))).toBe(false);
  });

  test('a non-designated client neither handles nor answers', async () => {
    game.users = usersWhereSelfIsDesignated(false);
    await api.onSocketMessage({ type: 'world.info', requestId: 'r1' }, bridgeId);
    expect(api.socketHandler.handleMessage).not.toHaveBeenCalled();
    expect(game.socket.emit).not.toHaveBeenCalled();
  });

  test('responses from other clients are ignored', async () => {
    game.users = usersWhereSelfIsDesignated(true);
    await api.onSocketMessage({ requestId: 'r1', success: true, isResponse: true }, 'someone');
    expect(api.socketHandler.handleMessage).not.toHaveBeenCalled();
    expect(game.socket.emit).not.toHaveBeenCalled();
  });

  test('a handler exception still produces an error response', async () => {
    game.users = usersWhereSelfIsDesignated(true);
    api.socketHandler.handleMessage = jest.fn(async () => {
      throw new Error('boom');
    });
    await api.onSocketMessage({ type: 'world.info', requestId: 'r2' }, bridgeId);
    expect(game.socket.emit).toHaveBeenCalledWith(
      SOCKET_NAME,
      expect.objectContaining({
        requestId: 'r2',
        success: false,
        message: 'boom',
        isResponse: true
      }),
      { recipients: [bridgeId] }
    );
  });
});
