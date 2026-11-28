/**
 * Input Validation Schemas for Foundry Local REST API
 * Defines validation rules and sanitization for all API endpoints
 */

/** The widest repeat (max - min + 1 choices) the regex guard treats as bounded. */
const MAX_SAFE_REPEAT = 16;

/** The most combined choices a run of adjacent bounded repeats may offer. */
const MAX_REPEAT_CHOICES = 256;

export class ValidationSchemas {
  constructor() {
    // Maximum limits to prevent abuse
    this.LIMITS = {
      MAX_QUERY_LENGTH: 100,
      MAX_RESULTS: 100,
      MAX_DICE_FORMULA_LENGTH: 50,
      MAX_REASON_LENGTH: 200,
      MAX_ID_LENGTH: 50,
      MAX_TYPE_LENGTH: 50,
      MAX_LOG_LINES: 1000, // DiagnosticsAPI.maxLogBuffer
      MAX_TIMEFRAME_SECONDS: 30 * 24 * 60 * 60
    };

    // Valid entity types
    this.VALID_TYPES = {
      actors: ['character', 'npc', 'vehicle', 'group'],
      items: [
        'weapon',
        'equipment',
        'consumable',
        'tool',
        'loot',
        'feature',
        'spell',
        'class',
        'backpack'
      ],
      scenes: ['scene'],
      dice: ['roll', 'damage', 'check', 'save'],
      // DiagnosticsAPI.captureLogEntry levels and determineLogSource values
      logLevels: ['log', 'info', 'warn', 'error'],
      logSources: ['foundry', 'module', 'system', 'api', 'unknown']
    };

    // Dangerous patterns to block
    this.DANGEROUS_PATTERNS = {
      sql: /(\b(SELECT|INSERT|UPDATE|DELETE|DROP|UNION|ALTER|CREATE|EXEC|SCRIPT)\b|--|;|\||\/\*|\*\/)/gi,
      xss: /<[^>]*>|javascript:|on\w+\s*=|<script|<\/script>|<iframe|<embed|<object/gi,
      command: /(\||;|`|\$\(|&&|\|\||>>|<<|\\n|\\r)/g,
      path: /(\.\.\/|\.\.\\|%2e%2e|%252e|\.%2e|%2e\.)/gi,
      template: /(\{\{|\}\}|\$\{|\}|<%|%>)/g,
      // Control characters are the point of this pattern
      // eslint-disable-next-line no-control-regex
      unicode: /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\uFEFF]/g
    };
  }

  /**
   * Test a DANGEROUS_PATTERNS entry against a value.
   *
   * The patterns carry the `g` flag (sanitizeString also uses them with
   * replace), and RegExp#test on a global regex resumes from lastIndex left by
   * the previous call. Without the reset, a match moved lastIndex forward and
   * the next value checked against the same pattern could pass unchecked.
   */
  matchesPattern(pattern, value) {
    pattern.lastIndex = 0;
    return pattern.test(value);
  }

  /**
   * Validate and sanitize actor search parameters
   */
  validateActorSearch(params) {
    const errors = [];
    const sanitized = {};

    // Validate query
    if (params.query !== undefined) {
      const queryValidation = this.validateString(
        params.query,
        'query',
        this.LIMITS.MAX_QUERY_LENGTH
      );
      if (!queryValidation.valid) {
        errors.push(queryValidation.error);
      } else {
        sanitized.query = queryValidation.value;
      }
    }

    // Validate type
    if (params.type !== undefined) {
      const typeValidation = this.validateEnum(params.type, 'type', this.VALID_TYPES.actors);
      if (!typeValidation.valid) {
        errors.push(typeValidation.error);
      } else {
        sanitized.type = typeValidation.value;
      }
    }

    // Validate limit
    if (params.limit !== undefined) {
      const limitValidation = this.validateNumber(
        params.limit,
        'limit',
        1,
        this.LIMITS.MAX_RESULTS
      );
      if (!limitValidation.valid) {
        errors.push(limitValidation.error);
      } else {
        sanitized.limit = limitValidation.value;
      }
    } else {
      sanitized.limit = 50; // Default
    }

    return {
      valid: errors.length === 0,
      errors,
      data: sanitized
    };
  }

  /**
   * Validate the optional fields of a query against per-field rules and
   * return only the fields that were given. Each rule is a function from the
   * raw value to a `{valid, value, error}` result. HTTP sends an empty
   * parameter (`?type=`) as '', which counts as absent.
   */
  validateFields(params, rules) {
    const errors = [];
    const sanitized = {};
    for (const [field, rule] of Object.entries(rules)) {
      const value = params[field];
      if (value === undefined || value === null || value === '') continue;
      const validation = rule(value, field);
      if (!validation.valid) {
        errors.push(validation.error);
      } else {
        sanitized[field] = validation.value;
      }
    }
    return { valid: errors.length === 0, errors, data: sanitized };
  }

  /**
   * Validate a short identifier-like value (a document type, a rarity key).
   * System-defined, so not checked against a fixed list.
   */
  validateToken(value, fieldName) {
    if (typeof value !== 'string') {
      return { valid: false, error: `${fieldName} must be a string` };
    }
    if (value.length > this.LIMITS.MAX_TYPE_LENGTH) {
      return {
        valid: false,
        error: `${fieldName} too long (max ${this.LIMITS.MAX_TYPE_LENGTH} characters)`
      };
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(value)) {
      return { valid: false, error: `Invalid ${fieldName} format` };
    }
    return { valid: true, value };
  }

  /**
   * Validate a strict boolean flag: unlike validateBoolean, a value that is
   * not a recognised boolean spelling is an error rather than `false`.
   */
  validateFlag(value, fieldName) {
    const validation = this.validateBoolean(value, fieldName);
    if (validation.valid && typeof value === 'number' && value !== 0 && value !== 1) {
      return { valid: false, error: `${fieldName} must be a boolean` };
    }
    return validation;
  }

  /**
   * Validate an ISO 8601 timestamp, keeping the caller's string.
   */
  validateTimestamp(value, fieldName) {
    if (typeof value !== 'string' || value.length > this.LIMITS.MAX_ID_LENGTH) {
      return { valid: false, error: `${fieldName} must be an ISO 8601 timestamp` };
    }
    if (!/^\d{4}-\d{2}-\d{2}/.test(value) || Number.isNaN(Date.parse(value))) {
      return { valid: false, error: `${fieldName} must be an ISO 8601 timestamp` };
    }
    return { valid: true, value };
  }

  /**
   * Validate item search parameters (GET /api/items).
   */
  validateItemSearch(params) {
    return this.validateFields(params, {
      query: (v, f) => this.validateString(v, f, this.LIMITS.MAX_QUERY_LENGTH),
      type: (v, f) => this.validateToken(v, f),
      rarity: (v, f) => this.validateToken(v, f),
      limit: (v, f) => this.validateNumber(v, f, 1, this.LIMITS.MAX_RESULTS)
    });
  }

  /**
   * Validate scene search parameters (GET /api/scenes).
   */
  validateSceneSearch(params) {
    return this.validateFields(params, {
      query: (v, f) => this.validateString(v, f, this.LIMITS.MAX_QUERY_LENGTH),
      limit: (v, f) => this.validateNumber(v, f, 1, this.LIMITS.MAX_RESULTS)
    });
  }

  /**
   * Validate recent-log parameters (GET /api/diagnostics/logs).
   * `lines` is capped at the size of DiagnosticsAPI's log buffer.
   */
  validateLogQuery(params) {
    return this.validateFields(params, {
      lines: (v, f) => this.validateNumber(v, f, 1, this.LIMITS.MAX_LOG_LINES),
      level: (v, f) => this.validateEnum(v, f, this.VALID_TYPES.logLevels),
      since: (v, f) => this.validateTimestamp(v, f),
      source: (v, f) => this.validateEnum(v, f, this.VALID_TYPES.logSources),
      includeStack: (v, f) => this.validateFlag(v, f)
    });
  }

  /**
   * Validate log search parameters (GET /api/diagnostics/search).
   *
   * `pattern` is a regular expression by design, so the injection patterns
   * used for search text do not apply; it is length-capped and must compile,
   * which turns a malformed pattern into a validation error rather than a
   * route failure.
   */
  validateLogSearch(params) {
    const result = this.validateFields(params, {
      pattern: (v, f) => this.validatePattern(v, f),
      timeframe: (v, f) => this.validateNumber(v, f, 1, this.LIMITS.MAX_TIMEFRAME_SECONDS),
      level: (v, f) => this.validateEnum(v, f, this.VALID_TYPES.logLevels),
      caseSensitive: (v, f) => this.validateFlag(v, f)
    });
    const pattern = params.pattern;
    if (pattern === undefined || pattern === null || pattern === '') {
      result.errors.unshift('pattern is required');
      result.valid = false;
    }
    return result;
  }

  /**
   * Validate error-diagnosis parameters (GET /api/diagnostics/errors).
   */
  validateErrorDiagnosis(params) {
    return this.validateFields(params, {
      timeframe: (v, f) => this.validateNumber(v, f, 1, this.LIMITS.MAX_TIMEFRAME_SECONDS)
    });
  }

  /**
   * Validate a caller-supplied regular expression source.
   */
  validatePattern(value, fieldName) {
    if (typeof value !== 'string') {
      return { valid: false, error: `${fieldName} must be a string` };
    }
    if (value.length > this.LIMITS.MAX_QUERY_LENGTH) {
      return {
        valid: false,
        error: `${fieldName} too long (max ${this.LIMITS.MAX_QUERY_LENGTH} characters)`
      };
    }
    try {
      new RegExp(value);
    } catch {
      return { valid: false, error: `${fieldName} is not a valid regular expression` };
    }
    const risk = this.backtrackingRisk(value);
    if (risk) {
      return { valid: false, error: `${fieldName} ${risk}, which can hang the log search` };
    }
    return { valid: true, value };
  }

  /**
   * Find a regex shape that backtracks badly, or return null.
   *
   * - A group repeated with `*`, `+` or `{…}` whose body holds a quantifier or
   *   an alternation (`(a+)+`, `(a|aa)*`): exponential.
   * - A backreference (`\\1`, `\\k<n>`).
   * - Two adjacent atoms where the first repeats without bound and the second
   *   is optional or also unbounded (`.*.*x`, `\\d+\\d+`): polynomial. A group
   *   counts by its first and last parts, so `(.*)(.*)x` is caught. A range
   *   wider than MAX_SAFE_REPEAT counts as unbounded, and a run of adjacent
   *   bounded repeats may offer at most MAX_REPEAT_CHOICES combinations. Two
   *   distinct literal characters (`a+b+`) are allowed; classes are not compared.
   *
   * A heuristic over the source text, run after the pattern has compiled. It
   * follows JavaScript, where a class ends at its first `]`. It narrows the
   * risk; a pattern it accepts can still be slow.
   * @returns {string|null} what was found, phrased for the error message
   */
  backtrackingRisk(source) {
    // A frame per open group. `leads`: some branch can begin with an optional
    // or unbounded part; `ends`: some branch can end with an unbounded part;
    // `nullable`: some branch can match nothing. `prev` describes the
    // unbounded run that the next part would follow: whether there is one,
    // and the literal characters it repeats (null when it repeats a class).
    const frame = (lookaround = false) => ({
      risky: false,
      prev: null,
      atStart: true,
      leads: false,
      ends: false,
      nullable: false,
      branchNullable: true,
      choices: 1,
      lookaround
    });
    const frames = [frame()];
    const top = () => frames[frames.length - 1];
    let i = 0;

    // Read a quantifier at i, if any, and step past it (and a lazy `?`).
    const readQuantifier = () => {
      const char = source[i];
      let quantifier = null;
      if (char === '*' || char === '+' || char === '?') {
        const spread = char === '?' ? 2 : Infinity;
        quantifier = { repeats: char !== '?', spread, optional: char !== '+' };
        i++;
      } else if (char === '{') {
        const match = /^\{(\d+)(,(\d*))?\}/.exec(source.slice(i));
        if (!match) return null;
        const min = Number(match[1]);
        const max = match[2] === undefined ? min : match[3] === '' ? Infinity : Number(match[3]);
        // `spread` counts the lengths the engine can try. Above a few a bound
        // stops helping: on a 500-character field `.{0,500}` backtracks like
        // `.*`. An exact count (`x{100}`) leaves no choice.
        const spread = max === Infinity ? Infinity : max - min + 1;
        quantifier = { repeats: max > 1, spread, optional: min === 0 };
        i += match[0].length;
      }
      if (quantifier && source[i] === '?') i++;
      return quantifier;
    };

    // Record one atom (or a closed group) and its quantifier; report an
    // unbounded part followed by a part that can start loose. A part that can
    // match nothing (`x?`, `\\b`, a lookaround, `(a|)`) does not separate the
    // parts on either side of it.
    const atom = (literal, group = null, zeroWidth = false) => {
      const current = top();
      const quantifier = readQuantifier();
      if (quantifier) current.risky = true;
      const char = group || literal === null ? null : literal.toLowerCase();
      // A group offers the choices its body ends with, times its own repeats
      const spread = (quantifier ? quantifier.spread : 1) * (group?.choices ?? 1);
      const wide = spread > MAX_SAFE_REPEAT;
      const finite = wide ? 1 : spread;
      const nullable = zeroWidth || Boolean(quantifier?.optional || group?.nullable);
      const startsLoose = Boolean(wide || quantifier?.optional || group?.leads);
      const unbounded = Boolean(wide || group?.ends);
      const prev = current.prev ?? { unbounded: false, literals: new Set(), choices: 1 };
      const overlaps = !(char !== null && prev.literals !== null && !prev.literals.has(char));
      if (overlaps && prev.unbounded && startsLoose) return 'has adjacent repeated parts';
      if (overlaps && finite > 1 && prev.choices * finite > MAX_REPEAT_CHOICES) {
        return 'has adjacent repeated parts';
      }
      if (current.atStart) {
        current.leads = current.leads || startsLoose;
        if (!nullable) current.atStart = false;
      }
      if (!nullable) current.branchNullable = false;

      const own = char === null ? null : new Set([char]);
      const union = prev.literals && own ? new Set([...prev.literals, ...own]) : null;
      const carried = prev.unbounded || prev.choices > 1;
      // A class (`.`, `\\w`, `[a-z]`) in an unbounded run matches what the run
      // matches, so it does not separate the run from the next part. Measured
      // in node on 500 characters: `.*..*x` costs as much as `.*.*x` (#53).
      const classInRun = char === null && !group && overlaps && prev.unbounded;
      if (!nullable && !unbounded && spread === 1 && !classInRun) {
        // A literal, or a group, that must consume and offers no choice ends
        // the run
        current.prev = { unbounded: false, literals: new Set(), choices: 1 };
      } else if (!nullable) {
        current.prev = {
          unbounded: unbounded || (overlaps && prev.unbounded),
          literals: overlaps && carried ? union : own,
          choices: (overlaps ? prev.choices : 1) * finite
        };
      } else if (unbounded) {
        current.prev = { unbounded: true, literals: carried ? union : own, choices: prev.choices };
      } else if (overlaps && finite > 1) {
        current.prev = { ...prev, literals: union, choices: prev.choices * finite };
      }
      // A nullable part that offers no choice, or matches other text, leaves
      // the run in front of it as it was
      return quantifier;
    };

    while (i < source.length) {
      const char = source[i];
      if (char === '\\') {
        const next = source[i + 1];
        if (/[1-9]/.test(next) || next === 'k') return 'has a nested quantifier or backreference';
        i += 2;
        const risk = atom(
          /[A-Za-z0-9]/.test(next) ? null : next,
          null,
          next === 'b' || next === 'B'
        );
        if (typeof risk === 'string') return risk;
      } else if (char === '[') {
        i++;
        while (i < source.length && source[i] !== ']') i += source[i] === '\\' ? 2 : 1;
        i++;
        const risk = atom(null);
        if (typeof risk === 'string') return risk;
      } else if (char === '(') {
        i++;
        const prefix = /^\?(?::|=|!|<=|<!|<[^>]*>)/.exec(source.slice(i));
        if (prefix) i += prefix[0].length;
        frames.push(frame(Boolean(prefix) && /^\?(=|!|<=|<!)/.test(prefix[0])));
      } else if (char === ')') {
        i++;
        const closed = frames.length > 1 ? frames.pop() : frame();
        closed.ends = closed.ends || Boolean(closed.prev?.unbounded);
        closed.nullable = closed.nullable || closed.branchNullable;
        closed.choices = Math.max(closed.choices, closed.prev?.choices ?? 1);
        const parent = top();
        const start = i;
        // A lookaround matches no text: it is nullable and has no edges
        const edges = closed.lookaround
          ? { leads: false, ends: false, nullable: true }
          : {
              leads: closed.leads,
              ends: closed.ends,
              nullable: closed.nullable,
              choices: closed.choices
            };
        const quantifier = atom(null, edges);
        if (typeof quantifier === 'string') return quantifier;
        if (quantifier?.repeats && closed.risky) return 'has a nested quantifier or backreference';
        if (closed.risky || i > start) parent.risky = true;
      } else if (char === '|') {
        const current = top();
        current.risky = true;
        current.ends = current.ends || Boolean(current.prev?.unbounded);
        current.nullable = current.nullable || current.branchNullable;
        current.choices = Math.max(current.choices, current.prev?.choices ?? 1);
        current.prev = null;
        current.atStart = true;
        current.branchNullable = true;
        i++;
      } else if (char === '^' || char === '$') {
        top().prev = null;
        i++;
      } else {
        i++;
        const risk = atom(char === '.' ? null : char);
        if (typeof risk === 'string') return risk;
      }
    }
    return null;
  }

  /**
   * Validate and sanitize compendium search parameters
   * (GET /api/compendium/search). Values arrive from HTTP as strings.
   */
  validateCompendiumSearch(params) {
    const errors = [];
    const sanitized = {};

    const strings = {
      query: this.LIMITS.MAX_QUERY_LENGTH,
      packType: this.LIMITS.MAX_TYPE_LENGTH,
      itemType: this.LIMITS.MAX_TYPE_LENGTH,
      source: this.LIMITS.MAX_QUERY_LENGTH
    };
    for (const [field, maxLength] of Object.entries(strings)) {
      if (params[field] === undefined) continue;
      // Lenient sanitising applies to the search text only
      const validation = this.validateString(
        params[field],
        field === 'query' ? 'query' : field,
        maxLength
      );
      if (!validation.valid) {
        errors.push(validation.error);
      } else if (validation.value !== '') {
        sanitized[field] = validation.value;
      }
    }

    if (params.compendiumId !== undefined) {
      const idValidation = this.validateId(params.compendiumId, 'compendiumId');
      if (!idValidation.valid) {
        errors.push(idValidation.error);
      } else {
        sanitized.compendiumId = idValidation.value;
      }
    }

    if (params.spellLevel !== undefined) {
      const levelValidation = this.validateNumber(params.spellLevel, 'spellLevel', 0, 9);
      if (!levelValidation.valid) {
        errors.push(levelValidation.error);
      } else {
        sanitized.spellLevel = levelValidation.value;
      }
    }

    const paging = { limit: [1, this.LIMITS.MAX_RESULTS, 20], offset: [0, 100000, 0] };
    for (const [field, [min, max, fallback]] of Object.entries(paging)) {
      if (params[field] === undefined) {
        sanitized[field] = fallback;
        continue;
      }
      const validation = this.validateNumber(params[field], field, min, max);
      if (!validation.valid) {
        errors.push(validation.error);
      } else {
        sanitized[field] = validation.value;
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      data: sanitized
    };
  }

  /**
   * Validate and sanitize dice roll parameters
   */
  validateDiceRoll(body) {
    const errors = [];
    const sanitized = {};

    // Formula is required
    if (!body.formula) {
      errors.push('Formula is required');
      return { valid: false, errors, data: {} };
    }

    // Validate formula
    const formulaValidation = this.validateDiceFormula(body.formula);
    if (!formulaValidation.valid) {
      errors.push(formulaValidation.error);
    } else {
      sanitized.formula = formulaValidation.value;
    }

    // Validate reason (optional)
    if (body.reason !== undefined) {
      const reasonValidation = this.validateString(
        body.reason,
        'reason',
        this.LIMITS.MAX_REASON_LENGTH
      );
      if (!reasonValidation.valid) {
        errors.push(reasonValidation.error);
      } else {
        sanitized.reason = this.sanitizeHTML(reasonValidation.value);
      }
    }

    // Validate advantage/disadvantage
    if (body.advantage !== undefined) {
      sanitized.advantage = Boolean(body.advantage);
    }
    if (body.disadvantage !== undefined) {
      sanitized.disadvantage = Boolean(body.disadvantage);
    }

    // Validate sendToChat
    if (body.sendToChat !== undefined) {
      sanitized.sendToChat = Boolean(body.sendToChat);
    }

    return {
      valid: errors.length === 0,
      errors,
      data: sanitized
    };
  }

  /**
   * Validate dice formula
   */
  validateDiceFormula(formula) {
    if (typeof formula !== 'string') {
      return { valid: false, error: 'Formula must be a string' };
    }

    if (formula.length > this.LIMITS.MAX_DICE_FORMULA_LENGTH) {
      return {
        valid: false,
        error: `Formula too long (max ${this.LIMITS.MAX_DICE_FORMULA_LENGTH} characters)`
      };
    }

    // Check for dangerous patterns
    for (const [name, pattern] of Object.entries(this.DANGEROUS_PATTERNS)) {
      if (this.matchesPattern(pattern, formula)) {
        return { valid: false, error: `Invalid formula: contains forbidden ${name} patterns` };
      }
    }

    // Allow only dice notation and basic math
    const validDicePattern = /^[0-9dDkKlLhH+\-*/() ]+$/;
    if (!validDicePattern.test(formula)) {
      return { valid: false, error: 'Invalid dice formula syntax' };
    }

    // Must contain at least one dice notation
    const hasDice = /\d*d\d+/i.test(formula);
    if (!hasDice && !/^\d+$/.test(formula)) {
      return {
        valid: false,
        error: 'Formula must contain dice notation (e.g., 1d20) or be a number'
      };
    }

    return { valid: true, value: formula.trim() };
  }

  /**
   * Validate entity ID
   */
  validateId(id, fieldName = 'id') {
    if (!id) {
      return { valid: false, error: `${fieldName} is required` };
    }

    if (typeof id !== 'string') {
      return { valid: false, error: `${fieldName} must be a string` };
    }

    if (id.length > this.LIMITS.MAX_ID_LENGTH) {
      return {
        valid: false,
        error: `${fieldName} too long (max ${this.LIMITS.MAX_ID_LENGTH} characters)`
      };
    }

    // Check for path traversal attempts
    if (this.matchesPattern(this.DANGEROUS_PATTERNS.path, id)) {
      return { valid: false, error: `Invalid ${fieldName}: contains path traversal patterns` };
    }

    // Check for injection attempts
    if (
      this.matchesPattern(this.DANGEROUS_PATTERNS.sql, id) ||
      this.matchesPattern(this.DANGEROUS_PATTERNS.command, id)
    ) {
      return { valid: false, error: `Invalid ${fieldName}: contains forbidden characters` };
    }

    // FoundryVTT IDs are typically alphanumeric with some special chars
    const validIdPattern = /^[a-zA-Z0-9_\-.]+$/;
    if (!validIdPattern.test(id)) {
      return { valid: false, error: `Invalid ${fieldName} format` };
    }

    return { valid: true, value: id };
  }

  /**
   * Validate string input
   */
  validateString(value, fieldName, maxLength) {
    if (value === undefined || value === null) {
      return { valid: true, value: '' };
    }

    if (typeof value !== 'string') {
      return { valid: false, error: `${fieldName} must be a string` };
    }

    if (value.length > maxLength) {
      return { valid: false, error: `${fieldName} too long (max ${maxLength} characters)` };
    }

    // Remove dangerous Unicode characters
    let sanitized = value.replace(this.DANGEROUS_PATTERNS.unicode, '');

    // Check for injection attempts
    for (const [name, pattern] of Object.entries(this.DANGEROUS_PATTERNS)) {
      if (this.matchesPattern(pattern, sanitized)) {
        // For search queries, we can be more lenient and just sanitize
        if (fieldName === 'query' && name !== 'xss') {
          sanitized = sanitized.replace(pattern, '');
        } else {
          return { valid: false, error: `${fieldName} contains forbidden ${name} patterns` };
        }
      }
    }

    return { valid: true, value: sanitized.trim() };
  }

  /**
   * Validate number input
   */
  validateNumber(value, fieldName, min, max) {
    if (value === undefined || value === null) {
      return { valid: false, error: `${fieldName} is required` };
    }

    // Whole numbers only. parseInt read leading digits, so '20abc' passed as
    // 20, '1e9' as 1 and '5.9' as 5.
    let num;
    if (typeof value === 'string') {
      if (!/^-?\d+$/.test(value)) {
        return { valid: false, error: `${fieldName} must be a whole number` };
      }
      num = Number(value);
    } else if (typeof value === 'number') {
      if (!Number.isNaN(value) && Number.isFinite(value) && !Number.isInteger(value)) {
        return { valid: false, error: `${fieldName} must be a whole number` };
      }
      num = value;
    } else {
      return { valid: false, error: `${fieldName} must be a number` };
    }

    if (isNaN(num)) {
      return { valid: false, error: `${fieldName} must be a valid number` };
    }

    if (!isFinite(num)) {
      return { valid: false, error: `${fieldName} must be finite` };
    }

    if (num < min) {
      return { valid: false, error: `${fieldName} must be at least ${min}` };
    }

    if (num > max) {
      return { valid: false, error: `${fieldName} must be at most ${max}` };
    }

    // Check for integer overflow
    if (num > Number.MAX_SAFE_INTEGER || num < Number.MIN_SAFE_INTEGER) {
      return { valid: false, error: `${fieldName} exceeds safe integer range` };
    }

    return { valid: true, value: Math.floor(num) };
  }

  /**
   * Validate enum value
   */
  validateEnum(value, fieldName, validValues) {
    if (!value) {
      return { valid: true, value: null };
    }

    if (typeof value !== 'string') {
      return { valid: false, error: `${fieldName} must be a string` };
    }

    const sanitized = value.toLowerCase().trim();

    if (!validValues.includes(sanitized)) {
      return {
        valid: false,
        error: `Invalid ${fieldName}. Must be one of: ${validValues.join(', ')}`
      };
    }

    return { valid: true, value: sanitized };
  }

  /**
   * Validate boolean value
   */
  validateBoolean(value, fieldName) {
    if (value === undefined || value === null) {
      return { valid: true, value: false };
    }

    if (typeof value === 'boolean') {
      return { valid: true, value };
    }

    if (typeof value === 'string') {
      const lower = value.toLowerCase();
      if (lower === 'true' || lower === '1') {
        return { valid: true, value: true };
      }
      if (lower === 'false' || lower === '0') {
        return { valid: true, value: false };
      }
    }

    if (typeof value === 'number') {
      return { valid: true, value: Boolean(value) };
    }

    return { valid: false, error: `${fieldName} must be a boolean` };
  }

  /**
   * Sanitize HTML content
   */
  sanitizeHTML(html) {
    if (!html) return '';

    // Remove script tags and event handlers
    let sanitized = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
    sanitized = sanitized.replace(/on\w+\s*=/gi, '');
    sanitized = sanitized.replace(/javascript:/gi, '');

    // Escape remaining HTML entities
    sanitized = sanitized
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;');

    return sanitized;
  }

  /**
   * Validate object against schema
   */
  validateObject(obj, schema) {
    const errors = [];
    const sanitized = {};

    for (const [field, rules] of Object.entries(schema)) {
      const value = obj[field];

      // Check required fields
      if (rules.required && (value === undefined || value === null)) {
        errors.push(`${field} is required`);
        continue;
      }

      // Skip optional undefined fields
      if (!rules.required && (value === undefined || value === null)) {
        continue;
      }

      // Validate by type
      let validation;
      switch (rules.type) {
        case 'string':
          validation = this.validateString(value, field, rules.maxLength || 100);
          break;
        case 'number':
          validation = this.validateNumber(value, field, rules.min || 0, rules.max || 1000);
          break;
        case 'boolean':
          validation = this.validateBoolean(value, field);
          break;
        case 'enum':
          validation = this.validateEnum(value, field, rules.values || []);
          break;
        case 'id':
          validation = this.validateId(value, field);
          break;
        default:
          errors.push(`Unknown validation type for ${field}`);
          continue;
      }

      if (!validation.valid) {
        errors.push(validation.error);
      } else {
        sanitized[field] = validation.value;
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      data: sanitized
    };
  }

  /**
   * Check for prototype pollution attempts
   */
  checkPrototypePollution(obj) {
    const dangerous = ['__proto__', 'constructor', 'prototype'];

    const check = (item, path = '') => {
      if (typeof item !== 'object' || item === null) {
        return false;
      }

      for (const key in item) {
        if (dangerous.includes(key)) {
          return true;
        }

        if (typeof item[key] === 'object' && item[key] !== null) {
          if (check(item[key], `${path}.${key}`)) {
            return true;
          }
        }
      }

      return false;
    };

    return check(obj);
  }

  /**
   * Create validation middleware
   */
  createValidator(schema) {
    return (params, body) => {
      // Check for prototype pollution
      if (this.checkPrototypePollution(params) || this.checkPrototypePollution(body)) {
        return {
          valid: false,
          errors: ['Invalid request: prototype pollution detected'],
          data: {}
        };
      }

      // Merge params and body for validation
      const input = { ...params, ...body };

      return this.validateObject(input, schema);
    };
  }
}
