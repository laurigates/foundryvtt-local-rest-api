/**
 * The bridge ends the process when it cannot start, so its supervisor sees it.
 */

import { createServer } from 'node:http';
import { jest } from '@jest/globals';
import { BridgeServer } from '../../lib/bridge-server.js';
import { FoundrySocketClient } from '../../lib/socket-client.js';

describe('BridgeServer start', () => {
  const env = { ...process.env };
  let exit;

  beforeEach(() => {
    process.env.API_KEY = 'key';
    process.env.API_PORT = '0';
    exit = jest.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });
    jest.spyOn(FoundrySocketClient.prototype, 'connect').mockResolvedValue();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.env = { ...env };
  });

  test('ends without an API key', () => {
    delete process.env.API_KEY;
    expect(() => new BridgeServer()).toThrow('exit 1');
  });

  test('ends when Foundry refuses the connection', async () => {
    FoundrySocketClient.prototype.connect.mockRejectedValue(new Error('refused'));
    const bridge = new BridgeServer();
    await expect(bridge.start()).rejects.toThrow('exit 1');
    expect(bridge.server).toBeNull();
  });

  test('ends when the port is taken', async () => {
    const other = createServer();
    await new Promise((resolve) => other.listen(0, resolve));
    process.env.API_PORT = String(other.address().port);
    await expect(new BridgeServer().start()).rejects.toThrow('exit 1');
    await new Promise((resolve) => other.close(resolve));
  });

  test('shuts down once, however often it is asked', async () => {
    const bridge = new BridgeServer();
    await bridge.start();
    const disconnect = jest.spyOn(bridge.socketClient, 'disconnect');
    exit.mockImplementation(() => {});
    await Promise.all([bridge.shutdown(0), bridge.shutdown(1)]);
    expect(exit.mock.calls).toEqual([[0]]);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(bridge.server.listening).toBe(false);
  });
});
