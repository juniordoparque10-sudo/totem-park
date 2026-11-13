const DEFAULT_RECOVERY_DELAY_MS = 20_000;
const DEFAULT_SKIP_DELAY_MS = 10_000;
const MIN_PROGRESS_SECONDS = 0.25;

function finiteCurrentTime(video) {
  const value = Number(video?.currentTime);
  return Number.isFinite(value) ? value : 0;
}

export function createWebVideoStallWatchdog({
  recoveryDelayMs = DEFAULT_RECOVERY_DELAY_MS,
  skipDelayMs = DEFAULT_SKIP_DELAY_MS,
  now = () => Date.now(),
  setTimeoutFn = (callback, delay) => setTimeout(callback, delay),
  clearTimeoutFn = (timerId) => clearTimeout(timerId),
  isVisible = () => globalThis.document?.visibilityState !== "hidden",
  onResume = () => {},
  onSkip = () => {},
  onDiagnostic = () => {},
} = {}) {
  let active = null;
  let generation = 0;

  function safeDetails(context, reason = context.reason) {
    return {
      executionId: context.executionId,
      itemId: context.itemId,
      reason,
      phase: context.phase,
      currentTime: finiteCurrentTime(context.video),
    };
  }

  function clearActiveTimer(context) {
    if (context?.timerId !== null) {
      clearTimeoutFn(context.timerId);
      context.timerId = null;
    }
  }

  function hasProgress(context) {
    return finiteCurrentTime(context.video) >= context.baselineTime + MIN_PROGRESS_SECONDS;
  }

  function cancelActive(reason) {
    if (!active) return;
    const context = active;
    clearActiveTimer(context);
    active = null;
    generation += 1;
    if (reason === "progress") onDiagnostic("VIDEO_STALL_CLEARED", safeDetails(context, reason));
  }

  function schedule(context, delay) {
    context.remainingMs = Math.max(0, delay);
    if (!isVisible()) return;
    context.deadlineMs = now() + context.remainingMs;
    const expectedGeneration = context.generation;
    context.timerId = setTimeoutFn(() => {
      if (!active || active !== context || generation !== expectedGeneration) return;
      context.timerId = null;
      if (!isVisible()) {
        context.remainingMs = 0;
        return;
      }
      if (hasProgress(context)) {
        cancelActive("progress");
        return;
      }
      if (context.phase === "waiting") {
        context.phase = "recovering";
        context.baselineTime = finiteCurrentTime(context.video);
        onDiagnostic("VIDEO_STALL_RECOVERY", safeDetails(context));
        onResume({ ...safeDetails(context), video: context.video });
        if (active === context) schedule(context, skipDelayMs);
        return;
      }
      const details = { ...safeDetails(context, "no-progress-after-recovery"), video: context.video };
      onDiagnostic("VIDEO_STALL_ADVANCE", safeDetails(context, details.reason));
      clearActiveTimer(context);
      active = null;
      generation += 1;
      onSkip(details);
    }, context.remainingMs);
  }

  function observeStall({ video, executionId, itemId = "", reason = "waiting" } = {}) {
    if (!video || executionId === undefined || executionId === null) return;
    if (active?.video === video && active.executionId === executionId) {
      if (!hasProgress(active)) return;
      cancelActive("progress");
    } else if (active) {
      cancelActive("media-change");
    }
    generation += 1;
    active = {
      video,
      executionId,
      itemId,
      reason,
      phase: "waiting",
      baselineTime: finiteCurrentTime(video),
      remainingMs: recoveryDelayMs,
      deadlineMs: 0,
      timerId: null,
      generation,
    };
    onDiagnostic("VIDEO_STALL_DETECTED", safeDetails(active));
    schedule(active, recoveryDelayMs);
  }

  function observeProgress({ video, executionId } = {}) {
    if (!active || active.video !== video || active.executionId !== executionId) return;
    if (hasProgress(active)) cancelActive("progress");
  }

  function cancel({ video, executionId, reason = "cancelled" } = {}) {
    if (!active) return;
    if (video && active.video !== video) return;
    if (executionId !== undefined && active.executionId !== executionId) return;
    cancelActive(reason);
  }

  function handleVisibilityChange() {
    if (!active) return;
    if (!isVisible()) {
      if (active.timerId !== null) {
        active.remainingMs = Math.max(0, active.deadlineMs - now());
        clearActiveTimer(active);
      }
      return;
    }
    if (active.timerId === null) schedule(active, active.remainingMs);
  }

  return {
    observeStall,
    observeProgress,
    cancel,
    handleVisibilityChange,
    dispose() {
      cancelActive("dispose");
    },
  };
}
