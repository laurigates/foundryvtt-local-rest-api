/**
 * Foundry Local REST API Module
 * Provides local HTTP endpoints for external integrations without third-party dependencies
 */

import { canVerifyRequests } from './auth.js';
import { SocketMessageHandler } from './socket-handler.js';
import { createApiConfigApp } from './api-config-app.js';
import {
  SOCKET_NAME,
  isResponseMessage,
  shouldHandleRequest,
  responseEmitArgs
} from './socket-routing.js';

class FoundryLocalRestAPI {
  constructor() {
    this.socketHandler = new SocketMessageHandler();
    this.isEnabled = false;
  }

  /**
   * Initialize the REST API module
   */
  static initialize() {
    console.log('Foundry Local REST API | Initializing module');

    // Create global instance
    window.foundryLocalRestAPI = new FoundryLocalRestAPI();

    // Register module settings
    window.foundryLocalRestAPI.registerSettings();

    // From init, so that errors while the world loads are in the log buffer
    if (window.foundryLocalRestAPI.wantsLogCapture()) {
      window.foundryLocalRestAPI.socketHandler.handlers.diagnostics.startLogCapture();
    }

    // Start API server if enabled
    Hooks.once('ready', () => {
      window.foundryLocalRestAPI.onReady();
    });
  }

  /**
   * Register module settings
   */
  registerSettings() {
    game.settings.register('foundryvtt-local-rest-api', 'enable-api', {
      name: game.i18n.localize('foundryvtt-local-rest-api.settings.enable-api.name'),
      hint: game.i18n.localize('foundryvtt-local-rest-api.settings.enable-api.hint'),
      scope: 'world',
      config: true,
      type: Boolean,
      default: false,
      onChange: (value) => {
        if (value) {
          this.enableSocketHandlers();
        } else {
          this.disableSocketHandlers();
        }
      }
    });

    // The public half of the API key. World settings are sent to every
    // client, so the key itself is never stored (ADR-0008).
    game.settings.register('foundryvtt-local-rest-api', 'api-key-verifier', {
      name: game.i18n.localize('foundryvtt-local-rest-api.settings.api-key.name'),
      hint: game.i18n.localize('foundryvtt-local-rest-api.settings.api-key.hint'),
      scope: 'world',
      config: false,
      type: String,
      default: '',
      onChange: (value) => this.socketHandler.setVerifier(value)
    });

    // Held the key in plain text up to 2.x; read once by migrateApiKey, then emptied
    game.settings.register('foundryvtt-local-rest-api', 'api-key', {
      scope: 'world',
      config: false,
      type: String,
      default: ''
    });

    game.settings.register('foundryvtt-local-rest-api', 'log-requests', {
      name: game.i18n.localize('foundryvtt-local-rest-api.settings.log-requests.name'),
      hint: game.i18n.localize('foundryvtt-local-rest-api.settings.log-requests.hint'),
      scope: 'world',
      config: true,
      type: Boolean,
      default: false
    });

    game.settings.registerMenu('foundryvtt-local-rest-api', 'api-config', {
      name: game.i18n.localize('foundryvtt-local-rest-api.settings.api-config.name'),
      hint: game.i18n.localize('foundryvtt-local-rest-api.settings.api-config.hint'),
      icon: 'fas fa-key',
      type: createApiConfigApp(foundry.applications.api),
      restricted: true
    });
  }

  /**
   * Whether this client's log buffer can be asked for: the API is enabled, and
   * the user is a Gamemaster, since only those answer requests.
   */
  wantsLogCapture() {
    if (!game.settings.get('foundryvtt-local-rest-api', 'enable-api')) return false;
    if (game.user) return game.user.isGM;
    // game.user does not exist until setup
    const user = game.data?.users?.find((u) => u._id === game.userId);
    return !user || user.role >= CONST.USER_ROLES.ASSISTANT;
  }

  /**
   * Called when FoundryVTT is ready
   */
  async onReady() {
    console.log('Foundry Local REST API | FoundryVTT ready');

    const isEnabled = game.settings.get('foundryvtt-local-rest-api', 'enable-api');

    // It may have started before the role was known, or while the API was on
    if (!this.wantsLogCapture()) this.socketHandler.handlers.diagnostics.stopLogCapture();

    // Every GM browser, not only the active GM's: the active GM can be the
    // bridge itself, which runs no module code. Repeating this is harmless.
    if (game.user.isGM && game.user.can('SETTINGS_MODIFY')) {
      await this.migrateApiKey();
      await this.removeUserKeys();
      this.warnAboutKey(isEnabled);
    }

    this.socketHandler.setVerifier(
      game.settings.get('foundryvtt-local-rest-api', 'api-key-verifier')
    );

    // Enable socket handlers if enabled
    if (isEnabled) {
      this.enableSocketHandlers();
    }
  }

  /**
   * Replace a key stored in plain text by 2.x with its verifier. The key keeps
   * working, but players could read it, so the GM is told to regenerate it.
   *
   * An existing verifier stays: it may belong to a newer key, generated after
   * an earlier run failed to empty the old setting.
   */
  async migrateApiKey() {
    const oldKey = game.settings.get('foundryvtt-local-rest-api', 'api-key');
    if (!oldKey) return;
    const hasVerifier = Boolean(game.settings.get('foundryvtt-local-rest-api', 'api-key-verifier'));
    if (!hasVerifier && !canVerifyRequests()) return;

    try {
      if (!hasVerifier) {
        const verifier = await this.socketHandler.authManager.deriveVerifier(oldKey);
        // Another GM may have set a key while this one was derived
        if (!game.settings.get('foundryvtt-local-rest-api', 'api-key-verifier')) {
          await game.settings.set('foundryvtt-local-rest-api', 'api-key-verifier', verifier);
        }
      }
      await game.settings.set('foundryvtt-local-rest-api', 'api-key', '');
    } catch (error) {
      console.error('Foundry Local REST API | Could not migrate the API key:', error);
      ui.notifications.error(
        game.i18n.localize('foundryvtt-local-rest-api.notifications.api-key-failed')
      );
      return;
    }
    if (hasVerifier) return;
    ui.notifications.warn(
      game.i18n.localize('foundryvtt-local-rest-api.notifications.api-key-migrated'),
      { permanent: true }
    );
  }

  /**
   * Delete the per-user keys 2.x could store in user flags. Nothing accepts
   * them any more, but every player can read them.
   */
  async removeUserKeys() {
    for (const user of game.users) {
      const flags = user.flags?.['foundryvtt-local-rest-api'] ?? {};
      try {
        for (const key of ['apiKey', 'apiKeyCreated']) {
          if (key in flags) await user.unsetFlag('foundryvtt-local-rest-api', key);
        }
      } catch (error) {
        console.warn('Foundry Local REST API | Could not remove an old user key:', error);
      }
    }
  }

  /**
   * Say why an enabled API would refuse every request.
   */
  warnAboutKey(isEnabled) {
    if (!isEnabled) return;
    if (!canVerifyRequests()) {
      ui.notifications.error(
        game.i18n.localize('foundryvtt-local-rest-api.notifications.insecure-context'),
        { permanent: true }
      );
    } else if (!game.settings.get('foundryvtt-local-rest-api', 'api-key-verifier')) {
      ui.notifications.warn(
        game.i18n.localize('foundryvtt-local-rest-api.notifications.api-key-missing')
      );
    }
  }

  /**
   * Generate a new API key and store its verifier.
   *
   * @returns {Promise<string>} The key. Only the caller has it; it cannot be read back later.
   */
  async generateApiKey() {
    const { authManager } = this.socketHandler;
    const apiKey = authManager.generateApiKey();
    const verifier = await authManager.deriveVerifier(apiKey);
    await game.settings.set('foundryvtt-local-rest-api', 'api-key-verifier', verifier);
    this.socketHandler.setVerifier(verifier);
    // Empty a 2.x key that was never converted. The new key is active by now
    // and only the caller can show it, so a failure here must not lose it;
    // migrateApiKey tries again at the next load.
    try {
      if (game.settings.get('foundryvtt-local-rest-api', 'api-key')) {
        await game.settings.set('foundryvtt-local-rest-api', 'api-key', '');
      }
    } catch (error) {
      console.warn('Foundry Local REST API | Could not remove the old API key:', error);
    }
    return apiKey;
  }

  /**
   * Enable socket message handlers
   */
  enableSocketHandlers() {
    if (this.isEnabled) {
      console.log('Foundry Local REST API | Socket handlers already enabled');
      return;
    }

    console.log('Foundry Local REST API | Enabling socket handlers...');

    try {
      // Only setup the socket handlers once - no bridge needed
      this.setupSocketHandlers();
      if (this.wantsLogCapture()) this.socketHandler.handlers.diagnostics.startLogCapture();

      this.isEnabled = true;

      ui.notifications.info(
        game.i18n.localize('foundryvtt-local-rest-api.notifications.api-enabled')
      );

      console.log('Foundry Local REST API | Socket handlers enabled');
    } catch (error) {
      console.error('Foundry Local REST API | Failed to enable socket handlers:', error);
      ui.notifications.error('Failed to enable REST API socket handlers');
    }
  }

  /**
   * Disable socket message handlers
   */
  disableSocketHandlers() {
    if (!this.isEnabled) {
      console.log('Foundry Local REST API | Socket handlers not enabled');
      return;
    }

    console.log('Foundry Local REST API | Disabling socket handlers...');
    this.isEnabled = false;

    // Remove our socket listener
    if (game.socket && this.socketListener) {
      game.socket.off(SOCKET_NAME, this.socketListener);
      this.socketListener = null;
    }
    this.socketHandler.handlers.diagnostics.stopLogCapture();

    ui.notifications.info(
      game.i18n.localize('foundryvtt-local-rest-api.notifications.api-disabled')
    );
  }

  /**
   * Setup socket message handlers
   */
  setupSocketHandlers() {
    if (!game.socket) {
      throw new Error('Game socket not available');
    }

    this.socketListener = (data, senderId) => this.onSocketMessage(data, senderId);
    game.socket.on(SOCKET_NAME, this.socketListener);

    console.log('Foundry Local REST API | Socket handlers registered');
  }

  /**
   * Answer one request received on the module socket.
   *
   * Responses go back on the same event (the server relays no other), only
   * to the sender, and only from the designated active GM so that one client
   * answers each request.
   *
   * @param {object} data       The message
   * @param {string} [senderId] The sending user's id, passed by Foundry's server
   */
  async onSocketMessage(data, senderId) {
    if (isResponseMessage(data)) return;
    if (!shouldHandleRequest(game.users, senderId)) return;

    let response;
    try {
      response = await this.socketHandler.handleMessage(data, senderId);
    } catch (error) {
      console.error('Foundry Local REST API | Error handling socket message:', error);
      response = {
        requestId: data?.requestId,
        success: false,
        error: 'Internal Server Error',
        message: error.message
      };
    }
    game.socket.emit(...responseEmitArgs(response, senderId));
  }
}

// Initialize when the module loads
Hooks.once('init', () => {
  FoundryLocalRestAPI.initialize();
});

// Export for external access
export { FoundryLocalRestAPI };
