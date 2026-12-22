/** The module event, the only one Foundry's server relays. */
export const MODULE_EVENT = 'module.foundryvtt-local-rest-api';

export const GM_ID = 'zzzzGamemaster01';
export const PLAYER_ID = 'bbbbbbbbPlayer01';

/** The part of Foundry's `world` answer that the bridge reads. */
export const WORLD = {
  users: [
    { _id: GM_ID, name: 'Gamemaster', role: 4 },
    { _id: 'aaaaAssistant001', name: 'Assistant', role: 3 },
    { _id: PLAYER_ID, name: 'Player', role: 1 }
  ]
};

/** Answer the bridge's `world` request on a mock server's socket, as Foundry does. */
export function serveWorld(socket) {
  socket.on('world', (acknowledge) => acknowledge(WORLD));
}

/** Send a module response the way Foundry relays it: with the sender's user id. */
export function relayResponse(socket, response, senderId = GM_ID) {
  socket.emit(MODULE_EVENT, { ...response, isResponse: true }, senderId);
}
