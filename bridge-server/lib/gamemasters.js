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

/** `world` returns the whole world, so an unknown sender must not trigger it at will. */
const RELOAD_INTERVAL = 30_000;

export class GamemasterList {
  constructor({ timeout = 15_000 } = {}) {
    this.timeout = timeout;
    this.reset();
  }

  /** Forget the users, for a new connection. */
  reset() {
    this.ids = new Set();
    this.loadedAt = null;
    this.loading = null;
  }

  /**
   * @param {object} socket   The connected Foundry socket
   * @param {string} [userId]
   * @returns {Promise<boolean>}
   * @throws When Foundry does not send its users
   */
  async includes(socket, userId) {
    if (!userId) return false;
    if (this.ids.has(userId)) return true;
    // Possibly a user promoted since the last load
    if (this.loadedAt === null || Date.now() - this.loadedAt >= RELOAD_INTERVAL) {
      await this.load(socket);
    }
    return this.ids.has(userId);
  }

  /** Load the users; simultaneous calls share one request. */
  load(socket) {
    if (!this.loading) {
      const loading = this.requestUsers(socket)
        .then((users) => {
          if (this.loading !== loading) return; // reset meanwhile
          this.ids = new Set(users.filter((u) => u.role >= LOWEST_GM_ROLE).map((u) => u._id));
          this.loadedAt = Date.now();
        })
        .finally(() => {
          if (this.loading === loading) this.loading = null;
        });
      this.loading = loading;
    }
    return this.loading;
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
