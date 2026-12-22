/**
 * The bridge's Foundry login over a real HTTP and Socket.IO connection.
 *
 * The server double follows what Foundry does with sessions: GET /join hands
 * out an anonymous one, POST /join ties a new one to a user, each socket is
 * told its user with a `session` event, and a restart forgets every session.
 * Module messages are answered only for logged-in sockets.
 */

import { createServer } from 'http';
import { Server } from 'socket.io';
import { NOT_LOGGED_IN } from '../../lib/module-errors.js';
import { FoundrySocketClient } from '../../lib/socket-client.js';
import { MODULE_EVENT, relayResponse, serveWorld } from '../helpers/foundry-users.js';

const USER_ID = 'Abcdefghij012345';

function fakeFoundry() {
  const sessions = new Map();
  let count = 0;
  const foundry = { password: 'pw', logins: 0 };

  const http = createServer((req, res) => {
    if (req.url !== '/join') return;
    if (foundry.failing === req.method) {
      res.statusCode = 503;
      return res.end('starting');
    }
    const session = `s${++count}`;
    res.setHeader('Set-Cookie', `session=${session}; Path=/`);
    if (req.method === 'GET') return res.end();
    let text = '';
    req.on('data', (chunk) => (text += chunk));
    req.on('end', () => {
      const { userId, password } = JSON.parse(text);
      if (password !== foundry.password) {
        res.statusCode = 401;
        return res.end('JOIN.ErrorInvalidPassword');
      }
      foundry.logins++;
      sessions.set(session, userId);
      return res.end(JSON.stringify({ status: 'success' }));
    });
  });

  const io = new Server(http, {
    allowRequest: (_req, callback) => callback(null, !foundry.refuseSockets)
  });
  io.on('connection', (socket) => {
    const session = /session=(\w+)/.exec(socket.handshake.headers.cookie ?? '')?.[1];
    const userId = sessions.get(session) ?? null;
    socket.emit('session', userId && { sessionId: session, userId });
    socket.on(MODULE_EVENT, ({ requestId }) => {
      if (userId) relayResponse(socket, { requestId, success: true, data: { userId } });
    });
    if (userId) serveWorld(socket);
  });

  foundry.start = () =>
    new Promise((resolve) => {
      http.listen(0, '127.0.0.1', () => {
        foundry.url = `http://127.0.0.1:${http.address().port}`;
        resolve();
      });
    });
  foundry.restart = () => {
    sessions.clear();
    // Closes the transport, which clients take for a lost connection
    for (const socket of io.sockets.sockets.values()) socket.conn.close();
  };
  foundry.stop = () => io.close();
  return foundry;
}

async function until(condition) {
  for (let i = 0; i < 200; i++) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('condition not met within 4 s');
}

describe('bridge login to Foundry', () => {
  let foundry;
  let client;

  beforeEach(async () => {
    foundry = fakeFoundry();
    await foundry.start();
    client = new FoundrySocketClient({
      foundryUrl: foundry.url,
      apiKey: 'k',
      userId: USER_ID,
      password: 'pw',
      requestTimeout: 1000,
      reconnectDelay: 10
    });
  });
  afterEach(async () => {
    client.disconnect();
    await foundry.stop();
  });

  test('a failed login fails the connection and says why (#5)', async () => {
    client.password = 'wrong';
    await expect(client.connect()).rejects.toThrow(
      'Could not log in to Foundry: Login failed (HTTP 401): JOIN.ErrorInvalidPassword'
    );
    expect(client.socket).toBeNull();
    expect(client.lastError.type).toBe('foundry_login');
  });

  test('logs in without a password when none is set, as a user without one', async () => {
    foundry.password = '';
    client.password = undefined;
    await client.connect();
    expect(await client.sendRequest('/api/world')).toEqual({ userId: USER_ID });
  });

  test('a missing password fails the login instead of connecting anonymously', async () => {
    client.password = undefined;
    await expect(client.connect()).rejects.toMatchObject({
      code: NOT_LOGGED_IN,
      message: expect.stringContaining('JOIN.ErrorInvalidPassword')
    });
    expect(client.socket).toBeNull();
  });

  test('an unreachable Foundry is reported as that, not as a failed login', async () => {
    client.foundryUrl = 'http://127.0.0.1:1';
    await expect(client.connect()).rejects.toMatchObject({ code: 'ECONNREFUSED' });
    expect(client.lastError.type).toBe('connection_refused');
  });

  test('a user lookup the network blocks is reported as a transport error', async () => {
    client.userId = undefined;
    client.username = 'Bridge';
    foundry.refuseSockets = true;
    await expect(client.connect()).rejects.toThrow('while resolving user id');
    expect(client.lastError.type).toBe('transport_error');
  });

  test.each(['GET', 'POST'])('HTTP 503 on %s /join is not a refused login', async (method) => {
    foundry.failing = method;
    await expect(client.connect()).rejects.toThrow('HTTP 503');
    expect(client.lastError.type).toBe('foundry_unavailable');
  });

  test('a user lookup without an answer is not a refused login', async () => {
    client.userId = undefined;
    client.username = 'Bridge';
    client.userLookupTimeout = 50; // the double never answers getJoinData
    await expect(client.connect()).rejects.toThrow('Timeout resolving user id');
    expect(client.lastError.type).toBe('foundry_unavailable');
  });

  test('logs in again after Foundry forgets the session', async () => {
    await client.connect();
    expect(await client.sendRequest('/api/world')).toEqual({ userId: USER_ID });

    client.lastLoginAt = 0; // the last login was long ago
    foundry.restart();
    await until(() => foundry.logins === 2 && client.isConnected && !client.loginError);
    expect(await client.sendRequest('/api/world')).toEqual({ userId: USER_ID });
  });

  test('while it cannot log in, requests fail at once with the reason', async () => {
    await client.connect();
    client.lastLoginAt = 0;
    foundry.password = 'changed';
    foundry.restart();
    await until(() => client.isConnected && client.loginError?.includes('InvalidPassword'));

    await expect(client.sendRequest('/api/world')).rejects.toMatchObject({
      code: 'Not Logged In',
      message: expect.stringContaining('JOIN.ErrorInvalidPassword')
    });
    expect(client.getTroubleshootingSuggestions()[0]).toContain('not logged in to Foundry');
  });
});
