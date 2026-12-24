/**
 * An abort signal for a fetch that must not wait forever: it aborts after `ms`, or as soon as `parent` does.
 *
 * It covers reading the response body as well. A caller with a `parent` can tell the two apart, because
 * `parent.aborted` stays false when time ran out. (AbortSignal.any does the same, but needs Safari 17.4.)
 */
export function deadlineSignal(ms: number, parent?: AbortSignal): AbortSignal {
  const controller = new AbortController();
  if (parent?.aborted) {
    controller.abort(parent.reason);
    return controller.signal;
  }
  const timer = setTimeout(() => controller.abort(new DOMException('The request took too long', 'TimeoutError')), ms);
  parent?.addEventListener('abort', () => {
    clearTimeout(timer);
    controller.abort(parent.reason);
  }, { once: true });
  return controller.signal;
}
