/**
 * Dice route against the v14 dice API.
 *
 * Doubles follow the public API docs: term classes under foundry.dice.terms,
 * Roll#evaluate() with no `async` option, Roll#toMessage(messageData).
 * The v13-era globals Die/NumericTerm/OperatorTerm and
 * CONST.CHAT_MESSAGE_TYPES are deliberately absent, as they are in v14.
 */

import { DiceAPI } from '../../scripts/routes/dice.js';

class FakeDie {
  constructor({ number, faces, results }) {
    this.number = number;
    this.faces = faces;
    this.results = results;
    this.total = results.filter((r) => r.active).reduce((s, r) => s + r.result, 0);
    this.modifiers = [];
  }
}
class FakeNumericTerm {
  constructor(n) {
    this.number = n;
    this.total = n;
  }
}
class FakeOperatorTerm {
  constructor(op) {
    this.operator = op;
  }
}

function makeRoll(formula) {
  const die = new FakeDie({ number: 1, faces: 20, results: [{ result: 20, active: true }] });
  return {
    formula,
    total: 25,
    terms: [die, new FakeOperatorTerm('+'), new FakeNumericTerm(5)],
    dice: [die],
    evaluate: jest.fn(async function () {
      return this;
    }),
    toMessage: jest.fn(async () => ({}))
  };
}

function mockRes() {
  const res = { statusCode: 200, body: null };
  res.status = jest.fn((code) => {
    res.statusCode = code;
    return res;
  });
  res.json = jest.fn((body) => {
    res.body = body;
    return res;
  });
  return res;
}

describe('DiceAPI on v14', () => {
  let savedGlobals;
  let lastRoll;

  beforeEach(() => {
    savedGlobals = {
      foundry: global.foundry,
      Roll: global.Roll,
      Die: global.Die,
      NumericTerm: global.NumericTerm,
      OperatorTerm: global.OperatorTerm,
      CONST: global.CONST
    };
    global.foundry = {
      dice: {
        terms: { Die: FakeDie, NumericTerm: FakeNumericTerm, OperatorTerm: FakeOperatorTerm }
      }
    };
    global.Roll = jest.fn((formula) => {
      lastRoll = makeRoll(formula);
      return lastRoll;
    });
    delete global.Die;
    delete global.NumericTerm;
    delete global.OperatorTerm;
    global.CONST = {}; // no CHAT_MESSAGE_TYPES in v14
  });

  afterEach(() => {
    Object.assign(global, savedGlobals);
  });

  test('evaluates without the removed async option and classifies terms', async () => {
    const res = mockRes();
    await new DiceAPI().rollDice({ body: { formula: '1d20+5' } }, res);

    expect(res.statusCode).toBe(200);
    expect(lastRoll.evaluate).toHaveBeenCalledWith();
    expect(res.body.success).toBe(true);
    expect(res.body.data.total).toBe(25);
    expect(res.body.data.terms.map((t) => t.type)).toEqual(['die', 'operator', 'number']);
    expect(res.body.data.critical).toEqual({ success: true, failure: false, naturalRolls: [20] });
  });

  test('posts to chat through Roll#toMessage', async () => {
    const res = mockRes();
    await new DiceAPI().rollDice(
      { body: { formula: '1d20+5', reason: 'Attack', sendToChat: true } },
      res
    );

    expect(res.statusCode).toBe(200);
    expect(lastRoll.toMessage).toHaveBeenCalledWith({ flavor: '1d20+5 - Attack' });
  });

  test('does not post to chat unless asked', async () => {
    const res = mockRes();
    await new DiceAPI().rollDice({ body: { formula: '1d20' } }, res);
    expect(lastRoll.toMessage).not.toHaveBeenCalled();
  });

  const roll = async (body) => {
    const res = mockRes();
    await new DiceAPI().rollDice({ body }, res);
    return res;
  };

  test.each([
    ['1d20+5', { advantage: true }, '2d20kh1+5'],
    ['d20', { disadvantage: true }, '2d20kl1'],
    ['1d20', { advantage: true, disadvantage: true }, '2d20kh1'],
    ['2d6', { advantage: true }, '2d6'],
    ['2d6', { disadvantage: true }, '2d6'],
    ['1d20', {}, '1d20']
  ])('%s with %j is rolled as %s', async (formula, options, rolled) => {
    const res = await roll({ formula, ...options });
    expect(global.Roll).toHaveBeenCalledWith(rolled);
    expect(res.body.data).toMatchObject({ formula, evaluatedFormula: rolled });
  });

  test.each([
    [undefined, 'Bad Request'],
    ['', 'Bad Request'],
    ['1d20; alert(1)', 'Invalid Formula'],
    ['@abilities.str.mod', 'Invalid Formula'],
    ['1d20 + x', 'Invalid Formula'],
    ['kh', 'Invalid Formula']
  ])('refuses %j without rolling', async (formula, error) => {
    const res = await roll({ formula });
    expect(res.statusCode).toBe(400);
    expect(res.body).toMatchObject({ success: false, error });
    expect(global.Roll).not.toHaveBeenCalled();
  });

  test.each(['2 + 3', '(4d6kh3 + 2) * 2', 'D20', '4d6dl1'])('accepts %s', async (formula) => {
    expect((await roll({ formula })).body.success).toBe(true);
  });

  test('reports a roll that Foundry cannot evaluate', async () => {
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
    global.Roll = jest.fn(() => {
      throw new Error('Unresolved term');
    });
    const res = await roll({ formula: '1d20' });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ success: false, error: 'Roll Error', message: 'Unresolved term' });
    logged.mockRestore();
  });

  test('counts kept dice only, and flags natural 20s and 1s on a d20', () => {
    const format = (...dice) =>
      new DiceAPI().formatRollResult({ formula: '', total: 0, terms: [], dice }, '', null);
    const die = (faces, ...results) =>
      new FakeDie({
        number: results.length,
        faces,
        results: results.map(([result, active]) => ({ result, active }))
      });

    const kept = format(die(20, [20, false], [7, true]), die(6, [6, true], [1, true]));
    expect(kept.breakdown).toEqual([
      { dice: '2d20', results: [7], total: 7 },
      { dice: '2d6', results: [6, 1], total: 7 }
    ]);
    expect(kept.critical).toEqual({ success: false, failure: false, naturalRolls: [7] });
    expect(kept.reason).toBeNull();

    expect(format(die(20, [20, true])).critical).toMatchObject({ success: true, failure: false });
    expect(format(die(20, [1, true])).critical).toMatchObject({ success: false, failure: true });
    expect(format(die(6, [1, true])).critical).toBeUndefined();
    expect(format().breakdown).toBeUndefined();
  });

  test('names a term it does not know', () => {
    class PoolTerm {
      total = 9;
    }
    const { terms } = new DiceAPI().formatRollResult(
      { formula: '', total: 9, terms: [new PoolTerm()], dice: [] },
      '{1d6,1d8}',
      'why'
    );
    expect(terms).toEqual([{ type: 'unknown', class: 'PoolTerm', total: 9 }]);
  });
});
