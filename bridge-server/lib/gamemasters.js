/**
 * Which Foundry users are Gamemasters.
 *
 * Any user can send a message on the module's socket event, so the bridge
 * believes a response only when it comes from a Gamemaster (ADR-0008).
 * Foundry's server supplies the sender's user id; roles come from the
 * `world` request, which every logged-in client makes when it loads.
 */

/** CONST.USER_ROLES.ASSISTANT, the lowest role for which User#isGM is true. */
const LOWEST_GM_ROLE = 3;

/** `world` returns the whole world, so a failed load is not repeated at every message. */
const RETRY_INTERVAL = 30_000;

export class GamemasterList {
  constructor({ timeout = 15_000 } = {}) {
    this.timeout = timeout;
    this.reset();
  }

  /** Forget the users, for a new connection. */
  reset() {
    this.ids = null;
    this.loading = null;
    this.failure = null;
    this.changes = [];
  }

  /**
   * @param {object} socket   The connected Foundry socket
   * @param {string} [userId]
   * @returns {Promise<boolean>}
   * @throws When Foundry does not send its users
   */
  async includes(socket, userId) {
    if (!userId) return false;
    if (!this.ids) {
      if (this.failure && Date.now() - this.failure.at < RETRY_INTERVAL) throw this.failure.error;
      await this.load(socket);
    }
    return this.ids?.has(userId) ?? false;
  }

  /** Load the users; simultaneous calls share one request. */
  load(socket) {
    if (!this.loading) {
      const loading = this.requestUsers(socket).then(
        (users) => {
          if (this.loading !== loading) return; // reset meanwhile
          this.loading = null;
          this.failure = null;
          this.ids = new Set();
          for (const user of users) this.setRole(user._id, user.role);
          for (const change of this.changes.splice(0)) this.applyChange(change);
        },
        (error) => {
          if (this.loading === loading) {
            this.loading = null;
            this.failure = { at: Date.now(), error };
          }
          throw error;
        }
      );
      this.loading = loading;
    }
    return this.loading;
  }

  /**
   * Follow role changes, from Foundry's document broadcasts: one change
   * (`modifyDocument`), or since v14 several (`modifyDocumentBatch`).
   */
  applyBroadcast(message) {
    const changes = Array.isArray(message?.results) ? message.results : [message];
    for (const change of changes) {
      if (change?.type !== 'User' || !Array.isArray(change.result)) continue;
      if (this.ids) this.applyChange(change);
      else this.changes.push(change);
    }
  }

  applyChange({ action, result }) {
    for (const entry of result) {
      if (action === 'delete') this.ids.delete(entry?._id ?? entry);
      else if (entry?.role !== undefined) this.setRole(entry._id, entry.role);
    }
  }

  setRole(userId, role) {
    if (role >= LOWEST_GM_ROLE) this.ids.add(userId);
    else this.ids.delete(userId);
  }

  requestUsers(socket) {
    return new Promise((resolve, reject) => {
      const fail = () => reject(new Error('Foundry did not send its user list'));
      const timer = setTimeout(fail, this.timeout);
      timer.unref();
      socket.emit('world', (world) => {
        clearTimeout(timer);
        if (Array.isArray(world?.users)) resolve(world.users);
        else fail();
      });
    });
  }
}
