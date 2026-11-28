export function createWebNowPlayingState() {
  let current = null;

  return {
    capture({
      scope,
      executionKey,
      payload,
      now = Date.now(),
    } = {}) {
      if (!scope || !executionKey || !payload) {
        current = null;
        return;
      }

      const sameExecution =
        current?.scope === scope &&
        current?.executionKey === executionKey;

      current = {
        scope,
        executionKey,
        startedAtMs: sameExecution
          ? current.startedAtMs
          : now,
        payload: { ...payload },
      };
    },

    read(scope) {
      if (!current || current.scope !== scope) {
        return null;
      }

      return {
        ...current.payload,
        lastMediaUpdateAt: new Date(current.startedAtMs),
      };
    },

    clear() {
      current = null;
    },
  };
}