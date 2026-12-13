// Safe wrapper around localStorage.
// localStorage can throw (private browsing, blocked cookies, full quota),
// so every access is wrapped in try/catch and the game keeps running without it.
const PREFIX = 'nexus.';

export const safeStorage = {
  getItem(key) {
    try {
      return window.localStorage.getItem(PREFIX + key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      window.localStorage.setItem(PREFIX + key, value);
    } catch {
      /* storage unavailable — progress simply won't persist */
    }
  },
  removeItem(key) {
    try {
      window.localStorage.removeItem(PREFIX + key);
    } catch {
      /* ignore */
    }
  },
};
