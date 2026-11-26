export function createPortalSubscriptionPool({
  subscribe,
  onError = () => {},
}) {
  const subscriptions = new Map();
  let disposed = false;

  function remove(key) {
    const entry = subscriptions.get(key);
    if (!entry) return;

    subscriptions.delete(key);
    entry.active = false;
    entry.stop?.();
  }

  function reconcile(targets = []) {
    if (disposed) return;

    const desired = new Set(
      targets.filter(Boolean)
    );

    for (const key of subscriptions.keys()) {
      if (!desired.has(key)) remove(key);
    }

    for (const key of desired) {
      if (subscriptions.has(key)) continue;

      const entry = {
        active: true,
        stop: null,
      };

      subscriptions.set(key, entry);

      const isCurrent = () =>
        !disposed &&
        entry.active &&
        subscriptions.get(key) === entry;

      try {
        const stop = subscribe(key, isCurrent);

        if (isCurrent()) {
          entry.stop = stop;
        } else {
          stop?.();
        }
      } catch (error) {
        remove(key);
        onError(error, key);
      }
    }
  }

  return {
    reconcile,

    keys() {
      return [...subscriptions.keys()];
    },

    size() {
      return subscriptions.size;
    },

    dispose() {
      if (disposed) return;
      disposed = true;

      for (const key of subscriptions.keys()) {
        remove(key);
      }
    },
  };
}