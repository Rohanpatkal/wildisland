/**
 * Lightweight synchronous publish/subscribe event bus for decoupled system communication.
 */
export class EventManager {
  constructor() {
    this._listeners = new Map();
  }

  /**
   * Registers an event listener and returns an unsubscribe helper.
   * @param {string} event
   * @param {Function} handler
   * @returns {Function} Unsubscribe callback
   */
  on(event, handler) {
    if (typeof event !== 'string' || !event || typeof handler !== 'function') {
      return () => {};
    }
    let set = this._listeners.get(event);
    if (!set) {
      set = new Set();
      this._listeners.set(event, set);
    }
    set.add(handler);
    return () => this.off(event, handler);
  }

  /**
   * Registers a one-time event listener and returns an unsubscribe helper.
   * @param {string} event
   * @param {Function} handler
   * @returns {Function} Unsubscribe callback
   */
  once(event, handler) {
    if (typeof handler !== 'function') return () => {};
    let offFn = () => {};
    const wrapper = (payload) => {
      offFn();
      handler(payload);
    };
    offFn = this.on(event, wrapper);
    return offFn;
  }

  /**
   * Removes a registered listener for `event`.
   * @param {string} event
   * @param {Function} handler
   */
  off(event, handler) {
    const set = this._listeners.get(event);
    if (!set) return;
    set.delete(handler);
    if (set.size === 0) {
      this._listeners.delete(event);
    }
  }

  /**
   * Dispatches `payload` to all current subscribers of `event`.
   * @param {string} event
   * @param {*} [payload]
   */
  emit(event, payload) {
    const set = this._listeners.get(event);
    if (!set || set.size === 0) return;
    const snapshot = Array.from(set);
    for (let i = 0; i < snapshot.length; i += 1) {
      snapshot[i](payload);
    }
  }

  /**
   * Returns active subscriber count for `event` (or all events if omitted).
   * @param {string | null} [event]
   * @returns {number}
   */
  listenerCount(event = null) {
    if (event) {
      return this._listeners.get(event)?.size || 0;
    }
    let total = 0;
    this._listeners.forEach((set) => {
      total += set.size;
    });
    return total;
  }

  /**
   * Clears all listeners, or listeners for a single event.
   * @param {string | null} [event]
   */
  clear(event = null) {
    if (event) {
      this._listeners.delete(event);
    } else {
      this._listeners.clear();
    }
  }
}
