/**
 * The real SocketMessageHandler, reached the way rest-api.js reaches it:
 * the version it reports, and what a dice reason looks like in chat.
 */

import { SocketMessageHandler } from '../../scripts/socket-handler.js';
import { DiceAPI } from '../../scripts/routes/dice.js';

const handlerFor = (moduleVersion) => {
  global.game = {
    version: '14.369',
    system: { version: '6.0.6' },
    world: { id: 'w' },
    modules: new Map(
      moduleVersion ? [['foundryvtt-local-rest-api', { version: moduleVersion }]] : []
    )
  };
  return new SocketMessageHandler();
};

test('status reports the installed module version (#11)', async () => {
  const response = await handlerFor('9.8.7').handleMessage({ type: 'status', requestId: 'r1' });
  expect(response.data).toMatchObject({
    status: 'ok',
    version: '9.8.7',
    querySystemEnabled: false
  });
});

test('a dice reason cannot put markup into the chat message (#5)', async () => {
  const { validationSchemas } = handlerFor();
  const roll = (reason) =>
    validationSchemas.validateDiceRoll({ formula: '1d20', reason, sendToChat: true });

  expect(roll('<img src=x onerror=alert(1)>').valid).toBe(false);
  expect(roll('<b>bold</b>').valid).toBe(false);

  const toMessage = jest.fn();
  global.foundry = {
    dice: { terms: { Die: class {}, NumericTerm: class {}, OperatorTerm: class {} } }
  };
  global.Roll = class {
    terms = [];
    dice = [];
    toMessage = toMessage;
    async evaluate() {}
  };
  const { data } = roll('Attack & "parry"');
  await new DiceAPI().rollDice({ body: data }, { json: jest.fn(), status: jest.fn() });

  expect(toMessage).toHaveBeenCalledWith({ flavor: '1d20 - Attack &amp; &quot;parry&quot;' });
});
