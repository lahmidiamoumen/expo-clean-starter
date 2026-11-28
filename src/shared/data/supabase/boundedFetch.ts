/** Bound requests so closing a workspace can wait for sync without retaining its key indefinitely. */
export const boundedFetch: typeof fetch = async (input, init) => {
  const controller = new AbortController();
  const forwardAbort = () => {
    controller.abort();
  };
  if (init?.signal?.aborted) controller.abort();
  init?.signal?.addEventListener('abort', forwardAbort, { once: true });
  const timer = setTimeout(() => {
    controller.abort();
  }, 15000);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    init?.signal?.removeEventListener('abort', forwardAbort);
  }
};
