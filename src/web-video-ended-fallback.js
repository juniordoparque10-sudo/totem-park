const DEFAULT_CHECK_DELAY_MS = 250;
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
  setTimeoutFn = (callback, delay) => setTimeout(callback, delay),
  clearTimeoutFn = (timerId) => clearTimeout(timerId),
} = {}) {
  let generation = 0;
  let pending = null;
  const handledExecutions = new WeakMap();

  function wasHandled(video, executionId) {
    return handledExecutions.get(video)?.has(executionId) === true;
  }

  function claim({ video, executionId } = {}) {
    if (!video || executionId === undefined || executionId === null || wasHandled(video, executionId)) return false;
    const executions = handledExecutions.get(video) || new Set();
    executions.add(executionId);
    handledExecutions.set(video, executions);
    return true;
  }

  function cancel() {
    generation += 1;
    if (pending?.timerId !== null && pending?.timerId !== undefined) clearTimeoutFn(pending.timerId);
    pending = null;
  }

  function observe({ video, executionId, onEnded } = {}) {
    if (!video || executionId === undefined || executionId === null || typeof onEnded !== "function") return;
    if (!isAtVideoEnd(video) || wasHandled(video, executionId)) return;
    if (pending?.video === video && pending.executionId === executionId) return;
    cancel();
    const expectedGeneration = generation;
    const context = { video, executionId, onEnded, timerId:null };
    pending = context;
    context.timerId = setTimeoutFn(() => {
      if (pending !== context || generation !== expectedGeneration) return;
      pending = null;
      if (video.ended === true && claim({ video, executionId })) onEnded();
    }, checkDelayMs);
  }

  return { claim, observe, cancel, dispose:cancel };
}
