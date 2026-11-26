export function createPortalMonitoring({
  visibility = globalThis.document,
  subscribe,
  enabled = true,
  onError = () => {},
} = {}) {
  let disposed = false;
  let active = false;
  let unsubscribe = null;
  let generation = 0;

  function stop() {
    generation += 1;
    active = false;
    const cleanup = unsubscribe;
    unsubscribe = null;
    cleanup?.();
  }

  function refresh() {
    if (disposed) return;

    const visible =
      !visibility || visibility.visibilityState === "visible";

    if (!enabled || !visible) {
      if (active) stop();
      return;
    }

    if (active) return;

    const current = ++generation;
    active = true;

    const isCurrent = () =>
      !disposed && active && generation === current;

    try {
      const cleanup = subscribe({ isCurrent });

      if (isCurrent()) {
        unsubscribe =
          typeof cleanup === "function" ? cleanup : null;
      } else {
        cleanup?.();
      }
    } catch (error) {
      stop();
      onError(error);
    }
  }

  visibility?.addEventListener("visibilitychange", refresh);

  refresh();

  return {
    setEnabled(value) {
      if (disposed) return;
      enabled = Boolean(value);
      refresh();
    },

    isActive() {
      return active && !disposed;
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      visibility?.removeEventListener(
        "visibilitychange",
        refresh
      );
      stop();
    },
  };
}