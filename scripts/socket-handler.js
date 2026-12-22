/**
 * Socket Message Handler for Foundry Local REST API v13+
 * Routes socket messages with enhanced security and v13 Query System support
 */

import { AuthManager } from './auth.js';
import { PermissionValidator } from './security/permissions.js';
import { ValidationSchemas } from './validation/schemas.js';
import { ActorsAPI } from './routes/actors.js';
import { ItemsAPI } from './routes/items.js';
import { DiceAPI } from './routes/dice.js';
import { ScenesAPI } from './routes/scenes.js';
import { WorldAPI } from './routes/world.js';
import { DiagnosticsAPI } from './routes/diagnostics.js';
import { CompendiumAPI } from './routes/compendium.js';

/** Categories whose documents carry ownership checked on read. */
const READ_CHECKED = ['actors', 'items', 'scenes'];

/**
 * What a LIMITED reader sees of an item or scene: the fields Foundry shows in
 * its sidebar and scene navigation, without sheet contents.
 */
const LIMITED_FIELDS = {
  items: ['id', 'name', 'type', 'img'],
  scenes: ['id', 'name', 'navName', 'img', 'thumb', 'active', 'navigation']
};

export class SocketMessageHandler {
  constructor() {
    this.authManager = new AuthManager();
    this.permissionValidator = new PermissionValidator();
    this.validationSchemas = new ValidationSchemas();
    this.validators = Object.freeze(this.buildValidators());

    // Initialize API handlers
    this.handlers = {
      actors: new ActorsAPI(),
      items: new ItemsAPI(),
      dice: new DiceAPI(),
      scenes: new ScenesAPI(),
      world: new WorldAPI(),
      diagnostics: new DiagnosticsAPI(),
      compendium: new CompendiumAPI()
    };

    // Register v13 Query handlers for RPC-style communication
    // Only register if game.socket exists (not in test environment)
    if (typeof game !== 'undefined' && game?.socket) {
      this.registerQueryHandlers();
    }
  }

  /**
   * Register FoundryVTT v13 Query System handlers
   * This provides a more reliable RPC mechanism with timeout support
   */
  registerQueryHandlers() {
    // Register in CONFIG for v13 Query System
    if (typeof CONFIG !== 'undefined') {
      CONFIG.foundryvtt_local_rest_api = {
        queryHandlers: {
          'api.request': this.handleQueryRequest.bind(this)
        }
      };
    }

    // The module socket listener is owned by FoundryLocalRestAPI.setupSocketHandlers,
    // which respects the enable-api setting and sends the response. Registering
    // handleMessage here as well ran every request twice and discarded one result.
  }

  /**
   * Handle v13 Query System requests with timeout and user targeting
   * @param {Object} request - The query request
   * @param {User} user - The user making the request
   * @returns {Promise} Query response
   */
  async handleQueryRequest(request, user) {
    // Validate user permissions at the query level
    if (!user || user.role < USER.PERMISSIONS.PLAYER) {
      throw new Error('Insufficient permissions for API access');
    }

    // Process through standard message handler with user context
    const response = await this.handleMessage({
      ...request,
      _queryUser: user // Attach user for permission checking
    });

    if (!response.success) {
      throw new Error(response.message || response.error);
    }

    return response.data;
  }

  /**
   * Set the public half of the API key (see auth.js)
   */
  setVerifier(verifier) {
    this.authManager.setVerifier(verifier);
  }

  /**
   * Handle incoming socket messages with enhanced security
   *
   * @param {object} data        The message; everything but `status` must be signed
   * @param {string} [senderId]  The sending user, as reported by Foundry's server
   */
  async handleMessage(data, senderId) {
    const requestId = data?.requestId;
    try {
      // Status needs no key
      if (data?.type === 'status' && requestId) {
        return this.createSuccessResponse(requestId, {
          status: 'ok',
          module: 'foundryvtt-local-rest-api',
          version: '2.0.0', // Updated for v13
          foundry: game.version,
          system: game.system.version,
          world: game.world.id,
          v13Features: true,
          querySystemEnabled: !!CONFIG.foundryvtt_local_rest_api?.queryHandlers
        });
      }

      const request = await this.authenticate(data, senderId);
      if (!request) {
        this.logRequest(data?.type, false, game.user);
        return this.createErrorResponse(
          requestId,
          'Unauthorized',
          data?.auth?.apiKey
            ? 'This module needs a bridge server that signs its requests; update the bridge to the same version as the module'
            : 'Valid API key required'
        );
      }

      return await this.handleRequest(request);
    } catch (error) {
      if (error.code === 'Validation Error') {
        return this.createErrorResponse(requestId, 'Validation Error', error.message);
      }
      console.error('Foundry Local REST API | Error handling socket message:', error);
      return this.createErrorResponse(requestId, 'Internal Server Error', error.message);
    }
  }

  /**
   * Run an authenticated request.
   */
  async handleRequest(data) {
    // Support both formats from bridge server
    const {
      type,
      endpoint, // Bridge server may send endpoint instead of type
      requestId,
      params = {},
      query = {}, // Bridge server sends query separately
      body = {},
      _queryUser // User from v13 Query System
    } = data;

    // Map endpoint to type if needed
    let messageType = type;
    if (!messageType && endpoint) {
      messageType = this.mapEndpointToType(endpoint, params);
    }

    // Merge query into params for compatibility. Destructuring defaults apply
    // only to undefined, so guard against `params: null` (or another
    // non-object) as well.
    const safeParams = params && typeof params === 'object' ? params : {};
    const mergedParams = { ...safeParams, query: { ...safeParams.query, ...query } };

    if (!messageType || !requestId) {
      return this.createErrorResponse(requestId, 'Invalid Request', 'Missing type or requestId');
    }

    // Get requesting user (from query system or current user)
    const user = _queryUser || game.user;

    // Validate input based on message type
    const validation = await this.validateInput(messageType, mergedParams, body);
    if (!validation.valid) {
      return this.createErrorResponse(requestId, 'Validation Error', validation.errors.join(', '));
    }

    // Check permissions for the operation
    const permissionCheck = await this.checkPermissions(messageType, validation.data, user);
    if (!permissionCheck.success) {
      this.logRequest(messageType, false, user, 'Permission denied');
      return this.createErrorResponse(requestId, permissionCheck.error, permissionCheck.message);
    }

    this.logRequest(messageType, true, user);

    // Route message to appropriate handler with validated data. For dice the
    // validated (sanitised) body replaces the raw one.
    const routedBody = messageType === 'dice.roll' ? validation.data : body;
    const result = await this.routeMessage(messageType, validation.data, routedBody, user);
    return this.createSuccessResponse(requestId, result);
  }

  /**
   * Map REST endpoint to message type
   */
  mapEndpointToType(endpoint, params) {
    const parts = endpoint.replace('/api/', '').split('/');

    if (parts[0] === 'actors') {
      return params.id ? 'actors.get' : 'actors.search';
    } else if (parts[0] === 'items') {
      return params.id ? 'items.get' : 'items.search';
    } else if (parts[0] === 'scenes') {
      return parts[1] === 'current' ? 'scenes.current' : params.id ? 'scenes.get' : 'scenes.search';
    } else if (parts[0] === 'world') {
      return 'world.info';
    } else if (parts[0] === 'dice' && parts[1] === 'roll') {
      return 'dice.roll';
    } else if (parts[0] === 'diagnostics') {
      return `diagnostics.${parts[1] || 'health'}`;
    } else if (parts[0] === 'compendium' && parts[1] === 'search') {
      return 'compendium.search';
    }

    return null;
  }

  /**
   * Check a message's signature.
   * @returns {Promise<object|null>} The request it carries, or null when refused
   */
  async authenticate(message, senderId) {
    return this.authManager.openRequest(message, senderId);
  }

  /**
   * Validate input based on message type.
   *
   * The bridge sends `params: {query: <HTTP query>, params: <route params>}`
   * (FoundrySocketClient.sendRequest); a direct caller may put the id at
   * `params.id`. Search validators return flat fields, which are passed on as
   * the request query so the route reads them from `req.query`.
   */
  async validateInput(type, params, body) {
    // Own properties only: `constructor` or `toString` is not an operation.
    const validate = Object.hasOwn(this.validators, type) ? this.validators[type] : null;
    if (!validate) {
      return { valid: false, errors: [`Unknown operation: ${type}`], data: {} };
    }
    return validate(params, body);
  }

  /**
   * The input validator of every named operation (ADR-0006 Decision 1). A type
   * missing from this table is not an operation and fails validation.
   */
  buildValidators() {
    const schemas = this.validationSchemas;
    const query = (params) => params.query || {};
    return {
      'actors.search': (params) => this.asQuery(schemas.validateActorSearch(query(params))),
      'actors.get': (params) => this.asId(params),
      'items.search': (params) => this.asQuery(schemas.validateItemSearch(query(params))),
      'items.get': (params) => this.asId(params),
      'scenes.search': (params) => this.asQuery(schemas.validateSceneSearch(query(params))),
      'scenes.get': (params) => this.asId(params),
      'scenes.current': () => this.noInput(),
      'world.info': () => this.noInput(),
      'dice.roll': (_params, body) => schemas.validateDiceRoll(body),
      'compendium.search': (params) =>
        this.asQuery(schemas.validateCompendiumSearch(query(params))),
      'diagnostics.logs': (params) => this.asQuery(schemas.validateLogQuery(query(params))),
      'diagnostics.search': (params) => this.asQuery(schemas.validateLogSearch(query(params))),
      'diagnostics.health': () => this.noInput(),
      'diagnostics.errors': (params) => this.asQuery(schemas.validateErrorDiagnosis(query(params)))
    };
  }

  /**
   * Validate a document id from the route params (bridge) or `params.id`
   * (direct caller).
   */
  asId(params) {
    const idValidation = this.validationSchemas.validateId(params.params?.id ?? params.id);
    return {
      valid: idValidation.valid,
      errors: idValidation.valid ? [] : [idValidation.error],
      data: idValidation.valid ? { id: idValidation.value } : {}
    };
  }

  /**
   * An operation without input: nothing the caller sent reaches the route.
   */
  noInput() {
    return { valid: true, errors: [], data: { query: {}, params: {} } };
  }

  /**
   * Wrap a search validator's flat result as the request query.
   */
  asQuery(validation) {
    return { ...validation, data: { query: validation.data, params: {} } };
  }

  /**
   * Check permissions for the operation
   */
  async checkPermissions(type, params, user) {
    const [category, action] = type.split('.');

    // System-level permission checks
    const systemOps = {
      'world.info': 'world.info',
      'scenes.current': 'scenes.current',
      'diagnostics.health': 'diagnostics.health',
      'diagnostics.logs': 'diagnostics.logs',
      'diagnostics.search': 'diagnostics.search',
      'diagnostics.errors': 'diagnostics.errors'
    };

    if (systemOps[type]) {
      return this.permissionValidator.validateSystemPermission(user, systemOps[type]);
    }

    // Document-level read checks. An unknown actor is Not Found here; an
    // unknown item or scene reaches its route, which answers 404 itself.
    if (action === 'get' && params.id && READ_CHECKED.includes(category)) {
      const access = this.readAccess(category, user, params.id);
      if (access.missing) {
        return category === 'actors'
          ? { success: false, error: 'Not Found', message: 'Actor not found' }
          : { success: true };
      }
      if (!access.allowed) {
        return {
          success: false,
          error: 'Forbidden',
          message: `You do not have permission to read this ${category.slice(0, -1)}`
        };
      }
    }

    if (category === 'dice' && action === 'roll') {
      // Check if user can roll dice
      if (!this.permissionValidator.hasMinimumRole(user, 'roll')) {
        return {
          success: false,
          error: 'Forbidden',
          message: 'Insufficient permissions to roll dice'
        };
      }
    }

    return { success: true };
  }

  /**
   * Route message to appropriate API handler with user context
   */
  async routeMessage(type, params, body, user) {
    const [category, action] = type.split('.');

    if (!category || !action) {
      throw new Error(`Invalid message type format: ${type}`);
    }

    const handler = this.handlers[category];
    if (!handler) {
      throw new Error(`Unknown API category: ${category}`);
    }

    // Create mock req/res objects with user context
    const mockReq = this.createMockRequest(params, body, user);
    const mockRes = this.createMockResponse();

    // Route to appropriate method
    switch (category) {
      case 'actors':
        await this.routeActorsMessage(handler, action, mockReq, mockRes);
        break;
      case 'items':
        await this.routeItemsMessage(handler, action, mockReq, mockRes);
        break;
      case 'dice':
        await this.routeDiceMessage(handler, action, mockReq, mockRes);
        break;
      case 'scenes':
        await this.routeScenesMessage(handler, action, mockReq, mockRes);
        break;
      case 'world':
        await this.routeWorldMessage(handler, action, mockReq, mockRes);
        break;
      case 'diagnostics':
        await this.routeDiagnosticsMessage(handler, action, mockReq, mockRes);
        break;
      case 'compendium':
        await this.routeCompendiumMessage(handler, action, mockReq, mockRes);
        break;
      default:
        throw new Error(`Unknown API category: ${category}`);
    }

    const responseData = mockRes.getData();

    // Search results are summaries; keep those whose document the user may
    // read. GMs see everything, as in PermissionValidator.filterByPermission.
    if (
      action === 'search' &&
      READ_CHECKED.includes(category) &&
      Array.isArray(responseData?.data) &&
      !user?.isGM
    ) {
      const readable = responseData.data
        .map((summary) => ({
          summary,
          access: this.readAccess(category, user, summary.id, summary.owner?.id)
        }))
        .filter(({ access }) => access.allowed);
      responseData.data = readable.map(({ summary, access }) =>
        category === 'actors'
          ? this.permissionValidator.sanitizeDocumentData(user, access.target, summary)
          : this.limitedView(category, summary, access)
      );
      responseData.total = responseData.data.length;
    }

    // A LIMITED reader of an item or scene gets its directory fields only
    if (
      action === 'get' &&
      (category === 'items' || category === 'scenes') &&
      responseData?.data &&
      !user?.isGM
    ) {
      const access = this.readAccess(category, user, params.id);
      responseData.data = this.limitedView(category, responseData.data, access);
    }

    // Sanitize single actor data
    if (category === 'actors' && action === 'get' && responseData?.data) {
      const actor = game.actors.get(params.id);
      if (actor) {
        responseData.data = this.permissionValidator.sanitizeDocumentData(
          user,
          actor,
          responseData.data
        );
      }
    }

    return responseData;
  }

  /**
   * Foundry shows every player the active scene, and scenes.current returns
   * it unchecked, so scenes.get and scenes.search answer the same for it.
   */
  isActiveScene(category, id) {
    return category === 'scenes' && id !== undefined && id === game.scenes?.active?.id;
  }

  /**
   * Whether a user may read an actor, item or scene, and whether in full.
   *
   * Actors need LIMITED and are sanitized by sanitizeDocumentData. World
   * items and scenes need LIMITED, and below OBSERVER answer their directory
   * fields only. An item on an actor needs OBSERVER on the actor, because a
   * limited actor sheet hides its inventory. The active scene is always read
   * in full, and GMs read everything.
   * @returns {{allowed: boolean, full: boolean, missing?: boolean, target?: object}}
   */
  readAccess(category, user, id, ownerId) {
    if (this.isActiveScene(category, id)) return { allowed: true, full: true };
    const target = this.readTarget(category, id, ownerId);
    if (!target) return { allowed: false, full: false, missing: true };
    if (user?.isGM) return { allowed: true, full: true, target };
    if (category === 'actors') {
      const allowed = this.permissionValidator.validateDocumentPermission(
        user,
        target,
        'read'
      ).success;
      return { allowed, full: allowed, target };
    }
    const { LIMITED, OBSERVER } = this.permissionValidator.DOCUMENT_PERMISSIONS;
    const level = this.permissionValidator.readLevel(user, target);
    // readTarget answers the owning actor for an item on an actor
    const embedded = category === 'items' && target !== game.items?.get(id);
    return { allowed: level >= (embedded ? OBSERVER : LIMITED), full: level >= OBSERVER, target };
  }

  /**
   * An item or scene payload as a reader without full access sees it.
   */
  limitedView(category, data, access) {
    if (access.full || !data) return data;
    const fields = LIMITED_FIELDS[category];
    return Object.fromEntries(fields.filter((f) => f in data).map((f) => [f, data[f]]));
  }

  /**
   * The document whose ownership decides whether a user may read an actor,
   * item or scene. An item on an actor takes the actor's ownership, as
   * Item#testUserPermission does for an embedded item; `ownerId` is the
   * owner a search summary names.
   * @returns {object|undefined}
   */
  readTarget(category, id, ownerId) {
    switch (category) {
      case 'actors':
        return game.actors?.get(id);
      case 'scenes':
        return game.scenes?.get(id);
      case 'items': {
        if (ownerId) return game.actors?.get(ownerId);
        const worldItem = game.items?.get(id);
        if (worldItem) return worldItem;
        for (const actor of game.actors?.values() ?? []) {
          if (actor.items?.get(id)) return actor;
        }
        return undefined;
      }
      default:
        return undefined;
    }
  }

  /**
   * Route actors messages
   */
  async routeActorsMessage(handler, action, req, res) {
    switch (action) {
      case 'search':
        await handler.searchActors(req, res);
        break;
      case 'get':
        if (!req.params.id) {
          throw new Error('Actor ID required');
        }
        await handler.getActor(req, res);
        break;
      // The API is read-only: ActorsAPI has no update/create/delete methods.
      // Cases that called them failed with "handler.updateActor is not a
      // function"; such actions now fall through to the unknown-action error.
      default:
        throw new Error(`Unknown actors action: ${action}`);
    }
  }

  /**
   * Route items messages
   */
  async routeItemsMessage(handler, action, req, res) {
    switch (action) {
      case 'search':
        await handler.searchItems(req, res);
        break;
      case 'get':
        if (!req.params.id) {
          throw new Error('Item ID required');
        }
        await handler.getItem(req, res);
        break;
      default:
        throw new Error(`Unknown items action: ${action}`);
    }
  }

  /**
   * Route dice messages
   */
  async routeDiceMessage(handler, action, req, res) {
    switch (action) {
      case 'roll':
        await handler.rollDice(req, res);
        break;
      default:
        throw new Error(`Unknown dice action: ${action}`);
    }
  }

  /**
   * Route scenes messages
   */
  async routeScenesMessage(handler, action, req, res) {
    switch (action) {
      case 'search':
        await handler.searchScenes(req, res);
        break;
      case 'get':
        if (!req.params.id) {
          throw new Error('Scene ID required');
        }
        await handler.getScene(req, res);
        break;
      case 'current':
        await handler.getCurrentScene(req, res);
        break;
      default:
        throw new Error(`Unknown scenes action: ${action}`);
    }
  }

  /**
   * Route world messages
   */
  async routeWorldMessage(handler, action, req, res) {
    switch (action) {
      case 'info':
        await handler.getWorldInfo(req, res);
        break;
      default:
        throw new Error(`Unknown world action: ${action}`);
    }
  }

  /**
   * Route diagnostics messages
   */
  async routeDiagnosticsMessage(handler, action, req, res) {
    switch (action) {
      case 'logs':
        await handler.getRecentLogs(req, res);
        break;
      case 'search':
        await handler.searchLogs(req, res);
        break;
      case 'health':
        await handler.getSystemHealth(req, res);
        break;
      case 'errors':
        await handler.diagnoseErrors(req, res);
        break;
      default:
        throw new Error(`Unknown diagnostics action: ${action}`);
    }
  }

  /**
   * Route compendium messages
   */
  async routeCompendiumMessage(handler, action, req, res) {
    switch (action) {
      case 'search':
        await handler.searchCompendium(req, res);
        break;
      default:
        throw new Error(`Unknown compendium action: ${action}`);
    }
  }

  /**
   * Create mock request object with user context
   */
  createMockRequest(params, body, user) {
    return {
      query: params.query || {},
      params: params.params || params,
      body: body || {},
      user: user, // v13: Attach user for permission checking in handlers
      headers: {}
    };
  }

  /**
   * Create mock response object for existing handlers
   */
  createMockResponse() {
    let responseData = null;
    let statusCode = 200;

    // json() and status() return the response object itself so handlers can
    // chain them (res.status(404).json(...)), as with Express. Arrow functions
    // returning `this` returned the SocketMessageHandler instead, so every
    // handler error path threw "res.status(...).json is not a function".
    const res = {
      json: (data) => {
        responseData = data;
        return res;
      },
      status: (code) => {
        statusCode = code;
        return res;
      },
      getData: () => {
        if (statusCode !== 200) {
          const error = new Error(responseData?.message || `HTTP ${statusCode}`);
          // A route's refusal of its input keeps its type (ADR-0003)
          if (responseData?.error === 'Validation Error') error.code = 'Validation Error';
          throw error;
        }
        return responseData;
      }
    };
    return res;
  }

  /**
   * Create success response for socket
   */
  createSuccessResponse(requestId, data) {
    return {
      requestId,
      success: true,
      result: data, // Bridge server expects 'result' not 'data'
      data, // Keep both for compatibility
      timestamp: Date.now(),
      v13: true // Indicate v13 features are available
    };
  }

  /**
   * Create error response for socket
   */
  createErrorResponse(requestId, error, message) {
    return {
      requestId,
      success: false,
      error,
      message,
      timestamp: Date.now()
    };
  }

  /**
   * Enhanced logging with user context
   */
  logRequest(type, authenticated, user, additionalInfo = '') {
    const logRequests = game.settings.get('foundryvtt-local-rest-api', 'log-requests');
    if (logRequests) {
      const authStatus = authenticated ? 'authenticated' : 'unauthorized';
      const userInfo = user
        ? `[${user.name}:${this.permissionValidator.getRoleName(user.role)}]`
        : '[anonymous]';
      const info = additionalInfo ? ` - ${additionalInfo}` : '';
      console.log(`Foundry Local REST API | ${type} ${userInfo} (${authStatus})${info}`);
    }
  }

  /**
   * Use v13's Query System to invoke API on specific user
   * @param {string} userId - Target user ID
   * @param {Object} request - API request
   * @param {number} timeout - Timeout in milliseconds
   * @returns {Promise} Query response
   */
  static async queryUser(userId, request, timeout = 5000) {
    // v13 Query System with timeout support
    const user = game.users.get(userId);
    if (!user) {
      throw new Error(`User ${userId} not found`);
    }

    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new Error(`Query timeout after ${timeout}ms`));
      }, timeout);

      // Use v13's query system
      game.socket.emit('module.foundryvtt-local-rest-api', {
        type: 'query',
        target: userId,
        request,
        callback: (response) => {
          clearTimeout(timeoutId);
          if (response.success) {
            resolve(response);
          } else {
            reject(new Error(response.message || response.error));
          }
        }
      });
    });
  }
}
