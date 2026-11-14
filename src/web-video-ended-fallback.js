const DEFAULT_CHECK_DELAY_MS = 250;
const DEFAULT_MONITOR_INTERVAL_MS = 1000;
const END_PROXIMITY_SECONDS = 0.25;

function isAtVideoEnd(video) {
  if (video?.ended === true) return true;
  const currentTime = Number(video?.currentTime);
  const duration = Number(video?.duration);
  return Number.isFinite(currentTime) && Number.isFinite(duration) && duration > 0 &&
    currentTime >= duration - END_PROXIMITY_SECONDS;
}

export function createWebVideoEndedFallback({
  checkDelayMs = DEFAULT_CHECK_DELAY_MS,
  monitorIntervalMs = DEFAULT_MONITOR_INTERVAL_MS,
  setTimeoutFn = (callback, delay) => setTimeout(callback, delay),
  clearTimeoutFn = (timerId) => clearTimeout(timerId),
  isVisible = () => typeof document === "undefined" || document.visibilityState === "visible",
} = {}) {
  let generation = 0;
  let active = null;
  const handledExecutions = new WeakMap();

  function wasHandled(video, executionId) {
    return handledExecutions.get(video)?.has(executionId) === true;
  }

  function claim({ video, executionId } = {}) {
    if (!video || executionId === undefined || executionId === null || wasHandled(video, executionId)) return false;
    if (active?.video === video && active.executionId === executionId) cancel();
    const executions = handledExecutions.get(video) || new Set();
    executions.add(executionId);
    handledExecutions.set(video, executions);
    return true;
  }

  function clearScheduled(context) {
    if (!context) return;
    if (context?.timerId !== null && context?.timerId !== undefined) clearTimeoutFn(context.timerId);
    context.timerId = null;
    if (context?.frameId !== null && context?.frameId !== undefined && typeof context.video?.cancelVideoFrameCallback === "function") {
      context.video.cancelVideoFrameCallback(context.frameId);
    }
    context.frameId = null;
  }

  function cancel() {
    generation += 1;
    clearScheduled(active);
    active = null;
  }

  function scheduleConfirmation(context) {
    if (active !== context || context.phase === "confirming") return;
    clearScheduled(context);
    context.phase = "confirming";
    const expectedGeneration = context.generation;
    context.timerId = setTimeoutFn(() => {
      if (active !== context || generation !== expectedGeneration) return;
      context.timerId = null;
      if (context.video.ended === true && claim(context)) {
        context.onEnded();
        return;
      }
      context.phase = "monitoring";
      scheduleMonitor(context);
    }, checkDelayMs);
  }

  function inspect(context) {
    if (active !== context || wasHandled(context.video, context.executionId)) return;
    clearScheduled(context);
    if (!isVisible()) {
      scheduleMonitor(context);
      return;
    }
    if (isAtVideoEnd(context.video)) {
      scheduleConfirmation(context);
      return;
    }
    scheduleMonitor(context);
  }

  function scheduleMonitor(context) {
    if (active !== context || context.phase === "confirming" || wasHandled(context.video, context.executionId)) return;
    clearScheduled(context);
    context.phase = "monitoring";
    context.timerId = setTimeoutFn(() => inspect(context), monitorIntervalMs);
    if (isVisible() && typeof context.video.requestVideoFrameCallback === "function") {
      context.frameId = context.video.requestVideoFrameCallback(() => inspect(context));
    }
  }

  function start({ video, executionId, onEnded } = {}) {
    if (!video || executionId === undefined || executionId === null || typeof onEnded !== "function" || wasHandled(video, executionId)) return;
    if (active?.video === video && active.executionId === executionId) {
      active.onEnded = onEnded;
      return;
    }
    cancel();
    const context = { video, executionId, onEnded, timerId:null, frameId:null, phase:"monitoring", generation };
    active = context;
    inspect(context);
  }

  function observe({ video, executionId, onEnded } = {}) {
    if (!video || executionId === undefined || executionId === null || typeof onEnded !== "function") return;
    if (!isAtVideoEnd(video) || wasHandled(video, executionId)) return;
    if (active?.video !== video || active.executionId !== executionId) start({ video, executionId, onEnded });
    if (!active || active.video !== video || active.executionId !== executionId) return;
    active.onEnded = onEnded;
    scheduleConfirmation(active);
  }

  function handleVisibilityChange() {
    if (!active || !isVisible() || active.phase === "confirming") return;
    inspect(active);
  }

  return { claim, start, observe, handleVisibilityChange, cancel, dispose:cancel };
}
