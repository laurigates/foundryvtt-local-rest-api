/**
 * PermissionValidator: roles, ownership levels, and what a user below Observer
 * gets to see of a document.
 */

import { PermissionValidator } from '../../scripts/security/permissions.js';

const validator = new PermissionValidator();
const user = (role, over = {}) => ({ id: 'u1', role, isGM: role === 4, ...over });

describe('validateSystemPermission', () => {
  const LOWEST_ROLE = {
    'world.info': 1,
    'scenes.current': 1,
    'diagnostics.logs': 3,
    'diagnostics.search': 3,
    'diagnostics.errors': 3,
    'diagnostics.health': 2,
    'anything.else': 1
  };

  test.each(Object.entries(LOWEST_ROLE))('%s needs role %i', (operation, lowest) => {
    for (let role = 0; role <= 4; role++) {
      expect(validator.validateSystemPermission(user(role), operation).success).toBe(
        role >= lowest
      );
    }
  });

  test.each([
    ['world.info', 0, 'Player'],
    ['diagnostics.health', 1, 'Trusted Player'],
    ['diagnostics.logs', 2, 'Assistant GM']
  ])('refusing %s names the role it needs', (operation, role, name) => {
    expect(validator.validateSystemPermission(user(role), operation)).toEqual({
      success: false,
      error: 'Forbidden',
      message: `Operation '${operation}' requires ${name} role or higher`
    });
  });

  test('refuses a missing user', () => {
    expect(validator.validateSystemPermission(null, 'world.info')).toMatchObject({
      success: false,
      error: 'Unauthorized'
    });
  });
});

describe('hasMinimumRole', () => {
  test.each(['create', 'update', 'delete', 'roll', 'chat', 'unknown'])(
    '%s needs a player',
    (operation) => {
      expect(validator.hasMinimumRole(user(0), operation)).toBe(false);
      expect(validator.hasMinimumRole(user(1), operation)).toBe(true);
    }
  );
});

test('getRoleName names every role', () => {
  expect([0, 1, 2, 3, 4, 5].map((role) => validator.getRoleName(role))).toEqual([
    'None',
    'Player',
    'Trusted Player',
    'Assistant GM',
    'Game Master',
    'Unknown'
  ]);
});

describe('validateDocumentPermission', () => {
  test.each([
    [null, {}],
    [user(1), null]
  ])('refuses a missing user or document', (who, document) => {
    expect(validator.validateDocumentPermission(who, document, 'read')).toMatchObject({
      success: false,
      error: 'Invalid Request'
    });
  });

  test('a GM may do anything, by flag or by role', () => {
    const locked = { ownership: { default: 0 }, canUserModify: () => false };
    for (const who of [user(1, { isGM: true }), user(4, { isGM: false })]) {
      expect(validator.validateDocumentPermission(who, locked, 'delete').success).toBe(true);
    }
  });

  test('a user below the role is refused whatever the document says', () => {
    const open = { ownership: { default: 3 }, canUserModify: () => true };
    expect(validator.validateDocumentPermission(user(0), open, 'update')).toMatchObject({
      success: false,
      message: 'Insufficient role for update operation'
    });
  });

  test('reading asks the document for LIMITED', () => {
    const document = { documentName: 'Actor', testUserPermission: jest.fn(() => false) };
    const who = user(1);
    expect(validator.validateDocumentPermission(who, document, 'read').message).toBe(
      'You do not have permission to read this Actor'
    );
    expect(document.testUserPermission).toHaveBeenCalledWith(who, 1);
  });

  test('other operations ask canUserModify', () => {
    const document = { canUserModify: jest.fn((_user, action) => action === 'update') };
    const who = user(1);
    expect(validator.validateDocumentPermission(who, document, 'update').success).toBe(true);
    expect(validator.validateDocumentPermission(who, document, 'delete').message).toBe(
      'You do not have permission to delete this document'
    );
  });

  test.each([
    ['read', 1],
    ['update', 3],
    ['delete', 3],
    ['view', 2]
  ])('without those methods, %s needs ownership level %i', (operation, lowest) => {
    for (let level = 0; level <= 3; level++) {
      const document = { ownership: { u1: level } };
      expect(validator.validateDocumentPermission(user(1), document, operation).success).toBe(
        level >= lowest
      );
    }
  });
});

describe('ownership levels', () => {
  test.each([
    ['the user’s own entry, even below the default', { ownership: { u1: 0, default: 3 } }, 0],
    ['the default without an entry', { ownership: { default: 2 } }, 2],
    ['none without either', { ownership: {} }, 0],
    ['owner of a document it created', { user: 'u1' }, 3],
    ['none on another user’s document', { user: 'u2' }, 0]
  ])('getDocumentPermissionLevel gives %s', (_name, document, level) => {
    expect(validator.getDocumentPermissionLevel(user(1), document)).toBe(level);
  });

  test.each([0, 1, 2, 3])('readLevel finds level %i through testUserPermission', (held) => {
    const document = { testUserPermission: (_user, level) => held >= level };
    expect(validator.readLevel(user(1), document)).toBe(held);
  });

  test('readLevel falls back to the ownership map, and a GM owns everything', () => {
    const document = { ownership: { u1: 1 } };
    expect(validator.readLevel(user(1), document)).toBe(1);
    expect(validator.readLevel(user(4), document)).toBe(3);
  });
});

describe('sanitizeDocumentData', () => {
  const data = () => ({
    id: 'a1',
    name: 'Xanathar',
    type: 'npc',
    img: 'x.webp',
    ownership: { default: 0 },
    permission: 0,
    flags: { secret: true },
    effects: ['e1'],
    system: {
      attributes: { hp: { value: 5, max: 9 }, ac: { value: 18 }, death: { success: 1 } },
      details: { level: 3, cr: 13, type: 'aberration', source: 'MM', biography: 'Secret plans' },
      abilities: { int: { value: 17 } }
    }
  });
  const withoutOwnership = (document) =>
    Object.fromEntries(
      Object.entries(document).filter(([key]) => !['ownership', 'permission'].includes(key))
    );
  const seenAt = (level) =>
    validator.sanitizeDocumentData(user(1), { ownership: { u1: level } }, data());

  test('a GM and an owner see everything', () => {
    expect(validator.sanitizeDocumentData(user(4), { ownership: {} }, data())).toEqual(data());
    const rest = withoutOwnership(data());
    expect(seenAt(3)).toMatchObject(rest);
    expect(seenAt(3)).toHaveProperty('ownership');
  });

  test('an observer sees all but the ownership data', () => {
    const rest = withoutOwnership(data());
    expect(seenAt(2)).toEqual(rest);
  });

  test('a limited user sees only the listed system fields', () => {
    expect(seenAt(1)).toEqual({
      id: 'a1',
      name: 'Xanathar',
      type: 'npc',
      img: 'x.webp',
      system: {
        attributes: { hp: { value: 5, max: 9 }, ac: { value: 18 } },
        details: { level: 3, cr: 13, type: 'aberration', source: 'MM' }
      }
    });
  });

  test('a limited user gets no keys for system fields the document lacks', () => {
    const document = { ownership: { u1: 1 } };
    const bare = { id: 'a1', system: { details: { cr: 1 } } };
    expect(validator.sanitizeDocumentData(user(1), document, bare).system).toEqual({
      details: { cr: 1 }
    });
    expect(validator.sanitizeDocumentData(user(1), document, { id: 'a1' })).toEqual({ id: 'a1' });
  });

  test('a user without permission sees only the public fields', () => {
    expect(seenAt(0)).toEqual({ id: 'a1', name: 'Xanathar', type: 'npc', img: 'x.webp' });
  });

  test('the original data is not changed', () => {
    const original = data();
    validator.sanitizeDocumentData(user(1), { ownership: {} }, original);
    expect(original).toEqual(data());
  });
});
