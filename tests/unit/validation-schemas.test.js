/**
 * The validators every request passes through, at their limits.
 */

import { ValidationSchemas } from '../../scripts/validation/schemas.js';

const schemas = new ValidationSchemas();
const letters = (count) => 'a'.repeat(count);

describe('validateNumber', () => {
  const check = (value) => schemas.validateNumber(value, 'limit', 1, 100);

  test.each([
    [1, 1],
    [100, 100],
    ['1', 1],
    ['100', 100],
    ['007', 7]
  ])('accepts %j', (value, number) => {
    expect(check(value)).toEqual({ valid: true, value: number });
  });

  test.each([
    [undefined, 'limit is required'],
    [null, 'limit is required'],
    [0, 'limit must be at least 1'],
    ['-5', 'limit must be at least 1'],
    [101, 'limit must be at most 100'],
    ['5.9', 'limit must be a whole number'],
    [5.9, 'limit must be a whole number'],
    ['20abc', 'limit must be a whole number'],
    ['x20', 'limit must be a whole number'],
    ['', 'limit must be a whole number'],
    [true, 'limit must be a number'],
    [Number.NaN, 'limit must be a valid number'],
    [Infinity, 'limit must be finite']
  ])('refuses %j', (value, error) => {
    expect(check(value)).toEqual({ valid: false, error });
  });

  test('refuses integers JavaScript cannot represent exactly', () => {
    for (const value of [2 ** 53, -(2 ** 53)]) {
      expect(schemas.validateNumber(value, 'n', -Infinity, Infinity)).toEqual({
        valid: false,
        error: 'n exceeds safe integer range'
      });
    }
  });
});

describe('validateString', () => {
  test('trims, drops control characters and allows the full length', () => {
    expect(schemas.validateString('  a\u0000b\u200B ', 'reason', 10)).toEqual({
      valid: true,
      value: 'ab'
    });
    expect(schemas.validateString(letters(10), 'reason', 10).valid).toBe(true);
    expect(schemas.validateString(letters(11), 'reason', 10)).toEqual({
      valid: false,
      error: 'reason too long (max 10 characters)'
    });
  });

  test('absent is empty; other types are refused', () => {
    expect(schemas.validateString(undefined, 'reason', 10)).toEqual({ valid: true, value: '' });
    expect(schemas.validateString(null, 'reason', 10)).toEqual({ valid: true, value: '' });
    expect(schemas.validateString(['a'], 'reason', 10)).toEqual({
      valid: false,
      error: 'reason must be a string'
    });
  });

  test.each([
    ['1; DROP TABLE', 'sql'],
    ['<b>hi</b>', 'xss'],
    ['onclick = x', 'xss'],
    ['`id`', 'command'],
    ['../etc', 'path'],
    ['${x', 'template']
  ])('%s: refused in a field, only stripped from a query unless it is markup', (value, kind) => {
    expect(schemas.validateString(value, 'reason', 50)).toEqual({
      valid: false,
      error: `reason contains forbidden ${kind} patterns`
    });
    expect(schemas.validateString(value, 'query', 50).valid).toBe(kind !== 'xss');
  });

  test('a query keeps the harmless part', () => {
    expect(schemas.validateString('orc; ../boss', 'query', 50).value).toBe('orc boss');
  });
});

describe('validateId', () => {
  test.each(['abcDEF0123456789', 'dnd5e.items', 'a_b-c', letters(50)])('accepts %s', (id) => {
    expect(schemas.validateId(id)).toEqual({ valid: true, value: id });
  });

  test.each([
    ['', 'id is required'],
    [undefined, 'id is required'],
    [42, 'id must be a string'],
    [letters(51), 'id too long (max 50 characters)'],
    ['../../etc', 'Invalid id: contains path traversal patterns'],
    ['a;b', 'Invalid id: contains forbidden characters'],
    ['a`b', 'Invalid id: contains forbidden characters'],
    ['a b', 'Invalid id format'],
    ['a/b', 'Invalid id format']
  ])('refuses %j', (id, error) => {
    expect(schemas.validateId(id)).toEqual({ valid: false, error });
  });
});

describe('validateBoolean and validateFlag', () => {
  test.each([
    [true, true],
    [false, false],
    ['TRUE', true],
    ['1', true],
    ['False', false],
    ['0', false],
    [1, true],
    [0, false],
    [undefined, false],
    [null, false]
  ])('%j reads as %s', (value, expected) => {
    expect(schemas.validateBoolean(value, 'flag')).toEqual({ valid: true, value: expected });
    expect(schemas.validateFlag(value, 'flag')).toEqual({ valid: true, value: expected });
  });

  test('a flag refuses what a boolean lets through', () => {
    expect(schemas.validateBoolean(2, 'flag')).toEqual({ valid: true, value: true });
    expect(schemas.validateFlag(2, 'flag')).toEqual({
      valid: false,
      error: 'flag must be a boolean'
    });
    for (const value of ['yes', '', {}]) {
      expect(schemas.validateBoolean(value, 'flag')).toEqual({
        valid: false,
        error: 'flag must be a boolean'
      });
    }
  });
});

describe('validateEnum, validateToken and validateTimestamp', () => {
  test('an enum ignores case and spaces and names the choices', () => {
    expect(schemas.validateEnum(' Warn ', 'level', ['warn', 'error'])).toEqual({
      valid: true,
      value: 'warn'
    });
    expect(schemas.validateEnum('', 'level', ['warn'])).toEqual({ valid: true, value: null });
    expect(schemas.validateEnum(1, 'level', ['warn'])).toEqual({
      valid: false,
      error: 'level must be a string'
    });
    expect(schemas.validateEnum('loud', 'level', ['warn', 'error'])).toEqual({
      valid: false,
      error: 'Invalid level. Must be one of: warn, error'
    });
  });

  test('a token is short and identifier-like', () => {
    expect(schemas.validateToken(letters(50), 'type').valid).toBe(true);
    expect(schemas.validateToken('very_rare-2', 'type')).toEqual({
      valid: true,
      value: 'very_rare-2'
    });
    expect(schemas.validateToken(letters(51), 'type').error).toBe(
      'type too long (max 50 characters)'
    );
    expect(schemas.validateToken(5, 'type').error).toBe('type must be a string');
    for (const value of ['a b', ' a', 'a!']) {
      expect(schemas.validateToken(value, 'type').error).toBe('Invalid type format');
    }
  });

  test('a timestamp starts with a full date', () => {
    const value = '2026-12-25T20:00:00Z';
    expect(schemas.validateTimestamp(value, 'since')).toEqual({ valid: true, value });
    for (const bad of [0, 'yesterday', '2026', '2026-13-45', `at ${value}`, value.padEnd(51)]) {
      expect(schemas.validateTimestamp(bad, 'since')).toEqual({
        valid: false,
        error: 'since must be an ISO 8601 timestamp'
      });
    }
  });
});

describe('request schemas', () => {
  test('an actor search has a default limit, and reports every bad field', () => {
    expect(schemas.validateActorSearch({})).toEqual({
      valid: true,
      errors: [],
      data: { limit: 50 }
    });
    expect(schemas.validateActorSearch({ query: ' orc ', type: 'NPC', limit: '5' })).toEqual({
      valid: true,
      errors: [],
      data: { query: 'orc', type: 'npc', limit: 5 }
    });
    const bad = schemas.validateActorSearch({ query: 1, type: 'dragon', limit: 0 });
    expect(bad).toMatchObject({ valid: false, data: {} });
    expect(bad.errors).toHaveLength(3);
  });

  test('a compendium search fills in paging and drops empty text', () => {
    expect(schemas.validateCompendiumSearch({ query: 'orc', source: '' })).toEqual({
      valid: true,
      errors: [],
      data: { query: 'orc', limit: 20, offset: 0 }
    });
    expect(
      schemas.validateCompendiumSearch({
        compendiumId: 'dnd5e.items',
        spellLevel: '9',
        itemType: 'spell',
        packType: 'Item',
        limit: '100',
        offset: '100000'
      }).data
    ).toEqual({
      compendiumId: 'dnd5e.items',
      spellLevel: 9,
      itemType: 'spell',
      packType: 'Item',
      limit: 100,
      offset: 100000
    });
    expect(
      schemas.validateCompendiumSearch({
        compendiumId: '../x',
        spellLevel: 10,
        source: '<b>',
        limit: 101,
        offset: -1
      }).errors
    ).toHaveLength(5);
  });

  test('a dice roll needs a formula and cleans the reason', () => {
    expect(schemas.validateDiceRoll({})).toEqual({
      valid: false,
      errors: ['Formula is required'],
      data: {}
    });
    expect(
      schemas.validateDiceRoll({
        formula: ' 1d20+5 ',
        reason: 'Orc\'s "attack"',
        advantage: 1,
        disadvantage: 0,
        sendToChat: 'yes'
      })
    ).toEqual({
      valid: true,
      errors: [],
      data: {
        formula: '1d20+5',
        reason: 'Orc&#x27;s &quot;attack&quot;',
        advantage: true,
        disadvantage: false,
        sendToChat: true
      }
    });
    expect(schemas.validateDiceRoll({ formula: '1d20', reason: letters(201) })).toEqual({
      valid: false,
      errors: ['reason too long (max 200 characters)'],
      data: { formula: '1d20' }
    });
  });

  test.each([
    [20, 'Formula must be a string'],
    [`1d6${'+1'.repeat(24)}`, 'Formula too long (max 50 characters)'],
    ['1d20; x', 'Invalid formula: contains forbidden sql patterns'],
    ['1d20 @x', 'Invalid dice formula syntax'],
    ['2+3', 'Formula must contain dice notation (e.g., 1d20) or be a number']
  ])('the formula %j is refused', (formula, error) => {
    expect(schemas.validateDiceFormula(formula)).toEqual({ valid: false, error });
  });

  test.each(['20', 'd20', '4d6kh3', `1d20${'+1'.repeat(23)}`])(
    'the formula %s passes',
    (formula) => {
      expect(schemas.validateDiceFormula(formula)).toEqual({ valid: true, value: formula });
    }
  );
});

test('sanitizeHTML removes scripts and escapes the rest', () => {
  expect(schemas.sanitizeHTML('')).toBe('');
  expect(schemas.sanitizeHTML('a<script>x()</script>b & <i onclick=y>javascript:z')).toBe(
    'ab &amp; &lt;i y&gt;z'
  );
});
