/**
 * diagnostics.search pattern shapes (#50).
 *
 * searchLogs runs the caller's regex synchronously in the answering GM's
 * browser tab against up to 1000 buffered entries. A quantified group that
 * itself contains a quantifier or an alternation, and a backreference, are
 * the shapes that backtrack exponentially, so the validator refuses them. The
 * check is a heuristic: it narrows the risk and does not remove it.
 */

import { SocketMessageHandler } from '../../scripts/socket-handler.js';
import { ValidationSchemas } from '../../scripts/validation/schemas.js';
import { SearchTimeoutError } from '../../scripts/routes/log-search.js';

const schemas = new ValidationSchemas();

describe('validatePattern refuses shapes that backtrack exponentially', () => {
  test.each([
    '(a+)+$',
    '(a*)*',
    '(a+)*b',
    '(a|aa)+',
    '(x|y)*z',
    '((ab)+)*',
    '((a+))+',
    '(?:x+)+',
    '(\\w+\\s?)+',
    '(a+?)+',
    '(a+){2,}',
    '(a*){3}',
    '(.)\\1',
    '(?<n>a)\\k<n>',
    // JavaScript closes a class at its first `]`: `[]` is an empty class and
    // `[^]` matches any character (unlike PCRE, where a leading `]` is literal)
    '[]a](a+)+',
    '[^]a](a+)+'
  ])('rejects %s', (pattern) => {
    const result = schemas.validatePattern(pattern, 'pattern');
    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/nested quantifier or backreference|adjacent repeated parts/);
  });

  test.each([
    'TypeError',
    'Type(Error)?|warn',
    'foo|bar',
    'a+b*c?',
    '(ab)+',
    '(abc){2}',
    '[(+)]+',
    '[a|b]+',
    '\\(a+\\)+',
    '\\d{3}-\\d+',
    'module\\.(foo|bar)',
    '\\\\1'
  ])('accepts %s', (pattern) => {
    expect(schemas.validatePattern(pattern, 'pattern')).toEqual({ valid: true, value: pattern });
  });
});

/**
 * Two unbounded atoms in a row that can match the same text backtrack
 * polynomially. Measured in node on one non-matching line: `.*.*x` takes
 * ~290 ms at 1,000 chars and ~2.6 s at 2,000; `.*.*.*x` did not finish in
 * 120 s. A required atom between them (`.*error.*`, ~1 ms) or two distinct
 * literals (`a+b+`) stays linear. Classes are not compared, so disjoint
 * classes such as `[a-z]+[0-9]+` are refused too (conservative).
 */
describe('validatePattern refuses adjacent unbounded atoms', () => {
  test.each([
    '.*.*x',
    '.*.*.*x',
    '\\d+\\d+$',
    '.*\\d+',
    '\\w+\\s*\\w+',
    '.*\\s?.*',
    'a+a+',
    'A+a*',
    '[a-z]+[0-9]+',
    // Groups pass their first and last parts to their neighbours
    '(.*)(.*)x',
    '.*(.*)x',
    '(?:.*)(?:.*)x',
    '.*(a|.*)x',
    '(a|.*)(.*)x',
    // Parts that can match nothing do not separate their neighbours
    '.*().*x',
    '.*(?:).*x',
    '.*(a|).*x',
    '.*(|a).*x',
    '.*(?=.).*x',
    '.*\\B.*x',
    '.*(\\b.*)x',
    'a+b?.*x',
    '\\d+-?\\d+x',
    // A large upper bound acts as unbounded on a 500-character field
    '.{0,500}.{0,500}x',
    '.{0,99}.{0,99}.{0,99}x',
    '\\d{1,999}\\d{1,999}x',
    '.{17,}?.*x',
    // Chains of small bounded repeats multiply their choices
    '.{0,16}.{0,16}.{0,16}x',
    '.{0,16}.{0,16}.{0,16}.{0,16}x',
    '.{1,16}.{1,16}.{1,16}.{1,16}.{1,16}.{1,16}x',
    '(.{0,16})(.{0,16})(.{0,16})(.{0,16})(.{0,16})x',
    '(?:.{1,16})(?:.{1,16})(?:.{1,16})(?:.{1,16})(?:.{1,16})(?:.{1,16})x',
    // A class or a bounded repeat between two unbounded parts does not
    // separate them; only a literal does (#53)
    '.*.{1,2}.*x',
    '.*\\w{1,3}.*x',
    '\\d+\\d{1,2}\\d+x',
    '.*..*x',
    '.*\\w.*x',
    '.*[a-z].*x'
  ])('rejects %s', (pattern) => {
    const result = schemas.validatePattern(pattern, 'pattern');
    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/adjacent repeated parts/);
  });

  test.each([
    '.*error.*',
    'TypeError.*undefined',
    'a+b+c+',
    'a+b*c?',
    '\\d+\\.\\d+',
    '\\w+ \\w+',
    '[*+]+x{2,5}y{3}',
    'a+?b*?c+',
    '.*(error)x',
    '(error).*',
    '(foo|bar).*baz',
    '.*(error).*',
    '.*\\berror\\b.*',
    '^.*$',
    'a+b+',
    '\\d{1,4}-\\d{1,4}',
    '.*\\d{2,3}x',
    '\\d{2,3}\\d{2,3}',
    '\\d{4}-\\d{2}-\\d{2}T\\d{20}',
    'x{100}.*',
    '(\\d{2,3})-(\\d{2,3})',
    '(?:ab{1,4})(?:c{1,4})',
    '.*\\.js',
    '\\w+\\.\\w+',
    '\\[\\w+\\] .*',
    'Error: .*',
    'TypeError: .* is not a function',
    'at \\w+ \\(.*\\.js:\\d+:\\d+\\)'
  ])('accepts %s', (pattern) => {
    expect(schemas.validatePattern(pattern, 'pattern').valid).toBe(true);
  });
});

describe('diagnostics.search through SocketMessageHandler', () => {
  test('a nested-quantifier pattern is a Validation Error and the route is not called', async () => {
    global.game = {
      user: { id: 'gm123', name: 'GM', role: 4, isGM: true },
      actors: new Map(),
      items: new Map(),
      settings: { get: jest.fn().mockReturnValue(false) }
    };
    const handler = new SocketMessageHandler();
    handler.authenticate = async (message) => message;
    const searchLogs = jest.spyOn(handler.handlers.diagnostics, 'searchLogs');

    const response = await handler.handleMessage({
      type: 'diagnostics.search',
      requestId: 'r1',
      auth: { apiKey: 'k' },
      params: { query: { pattern: '(a+)+$' }, params: {} },
      body: null
    });

    expect(response.error).toBe('Validation Error');
    expect(searchLogs).not.toHaveBeenCalled();
  });
});

describe('a search that runs out of time, through SocketMessageHandler', () => {
  test('answers a Validation Error, not an Internal Server Error', async () => {
    global.game = {
      user: { id: 'gm123', name: 'GM', role: 4, isGM: true },
      actors: new Map(),
      items: new Map(),
      settings: { get: jest.fn().mockReturnValue(false) }
    };
    const handler = new SocketMessageHandler();
    handler.authenticate = async (message) => message;
    handler.handlers.diagnostics.runSearch = () => Promise.reject(new SearchTimeoutError(2000));

    const response = await handler.handleMessage({
      type: 'diagnostics.search',
      requestId: 'r1',
      auth: { apiKey: 'k' },
      params: { query: { pattern: 'x' }, params: {} },
      body: null
    });

    expect(response.success).toBe(false);
    expect(response.error).toBe('Validation Error');
    expect(response.message).toContain('2000 ms');
  });
});
