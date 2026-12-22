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

  test('an unknown sender does not make it load again', async () => {
    await list.includes(socket, GM_ID);
    expect(await list.includes(socket, PLAYER_ID)).toBe(false);
    expect(socket.emit).toHaveBeenCalledTimes(1);
  });

  const update = (changes, action = 'update') => ({ type: 'User', action, result: [changes] });

  test.each([
    ['v13, or v14 without side effects', (change) => change],
    [
      'a v14 batch',
      (change) => ({ results: [{ type: 'Actor', action: 'update', result: [] }, change] })
    ]
  ])('follows role changes: %s', async (_shape, wrap) => {
    await list.includes(socket, GM_ID);
    list.applyBroadcast(wrap(update({ _id: GM_ID, role: 1 })));
    list.applyBroadcast(wrap(update({ _id: PLAYER_ID, role: 3 })));
    expect(await list.includes(socket, GM_ID)).toBe(false);
    expect(await list.includes(socket, PLAYER_ID)).toBe(true);
  });

  test('follows created and deleted users, and ignores everything else', async () => {
    await list.includes(socket, GM_ID);
    list.applyBroadcast(update({ _id: NEW_GM, role: 4 }, 'create'));
    expect(await list.includes(socket, NEW_GM)).toBe(true);
    list.applyBroadcast({ type: 'User', action: 'delete', result: [NEW_GM] });
    expect(await list.includes(socket, NEW_GM)).toBe(false);

    list.applyBroadcast(update({ _id: GM_ID, flags: {} }));
    list.applyBroadcast({ type: 'Actor', action: 'update', result: [{ _id: GM_ID, role: 1 }] });
    for (const malformed of [null, 'x', {}, { type: 'User' }, { results: [null] }]) {
      list.applyBroadcast(malformed);
    }
    list.applyBroadcast(update(null));
    expect(await list.includes(socket, GM_ID)).toBe(true);
  });

  test('a role changed while the users load is not lost', async () => {
    let answer;
    socket.emit.mockImplementationOnce((_event, acknowledge) => (answer = acknowledge));
    const pending = list.includes(socket, GM_ID);
    list.applyBroadcast(update({ _id: GM_ID, role: 1 }));
    answer(world);
    expect(await pending).toBe(false);
  });

  test('a reset forgets a demoted Gamemaster', async () => {
    await list.includes(socket, GM_ID);
    world.users[0].role = 1;
    list.reset();
    expect(await list.includes(socket, GM_ID)).toBe(false);
  });

  test.each([
    ['does not answer', () => {}],
    ['sends no users', (_event, acknowledge) => acknowledge(null)]
  ])('throws when Foundry %s, and asks again after 30 seconds', async (_what, failure) => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    socket.emit.mockImplementationOnce(failure);
    for (let i = 0; i < 3; i++) {
      await expect(list.includes(socket, GM_ID)).rejects.toThrow('did not send its user list');
    }
    expect(socket.emit).toHaveBeenCalledTimes(1);
    now.mockReturnValue(1_030_000);
    expect(await list.includes(socket, GM_ID)).toBe(true);
  });
});
