import { jest } from '@jest/globals';
import { GamemasterList } from '../../lib/gamemasters.js';
import { GM_ID, PLAYER_ID, WORLD } from '../helpers/foundry-users.js';

const NEW_GM = 'ccccccNewGm00001';

describe('GamemasterList', () => {
  let list;
  let socket;
  let world;

  beforeEach(() => {
    world = structuredClone(WORLD);
    socket = { emit: jest.fn((_event, acknowledge) => acknowledge(world)) };
    list = new GamemasterList({ timeout: 50 });
  });
  afterEach(() => jest.restoreAllMocks());

  test.each([
    ['a Gamemaster', GM_ID, true],
    ['an Assistant Gamemaster, who is a GM to User#isGM', 'aaaaAssistant001', true],
    ['a player', PLAYER_ID, false],
    ['an unknown user', 'dddddUnknown0001', false],
    ['no sender', undefined, false]
  ])('%s', async (_who, userId, expected) => {
    expect(await list.includes(socket, userId)).toBe(expected);
  });

  test('loads the users once, also for simultaneous questions', async () => {
    await Promise.all([list.includes(socket, GM_ID), list.includes(socket, GM_ID)]);
    await list.includes(socket, GM_ID);
    expect(socket.emit).toHaveBeenCalledTimes(1);
  });

  test('finds a user promoted later, but reloads at most every 30 seconds', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    await list.includes(socket, GM_ID);
    world.users.push({ _id: NEW_GM, role: 4 });

    for (let i = 0; i < 5; i++) expect(await list.includes(socket, NEW_GM)).toBe(false);
    expect(socket.emit).toHaveBeenCalledTimes(1);

    now.mockReturnValue(1_030_000);
    expect(await list.includes(socket, NEW_GM)).toBe(true);
  });

  test('a reset forgets a demoted Gamemaster', async () => {
    await list.includes(socket, GM_ID);
    world.users[0].role = 1;
    list.reset();
    expect(await list.includes(socket, GM_ID)).toBe(false);
  });

  test('throws when Foundry does not answer or sends no users, then tries again', async () => {
    socket.emit.mockImplementationOnce(() => {});
    await expect(list.includes(socket, GM_ID)).rejects.toThrow('did not send its user list');
    socket.emit.mockImplementationOnce((_event, acknowledge) => acknowledge(null));
    await expect(list.includes(socket, GM_ID)).rejects.toThrow('did not send its user list');
    expect(await list.includes(socket, GM_ID)).toBe(true);
  });
});
