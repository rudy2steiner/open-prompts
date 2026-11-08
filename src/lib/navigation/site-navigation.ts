export const SITE_NAV_FALLBACK_MS = 4_000;

type TimerHandle = unknown;

type NavigationFallbackRuntime = {
  schedule: (task: () => void, delay: number) => TimerHandle;
  cancel: (handle: TimerHandle) => void;
  assign: (href: string) => void;
};

export type NavigationFallback = {
  cancel: () => void;
};

export function createNavigationFallback(
  href: string,
  runtime: NavigationFallbackRuntime,
): NavigationFallback {
  let active = true;
  const handle = runtime.schedule(() => {
    if (!active) return;
    active = false;
    runtime.assign(href);
  }, SITE_NAV_FALLBACK_MS);

  return {
    cancel() {
      if (!active) return;
      active = false;
      runtime.cancel(handle);
    },
  };
}

type IdleHandle = unknown;

type IdlePrefetchRuntime = {
  scheduleIdle: (task: () => void) => IdleHandle;
  cancelIdle: (handle: IdleHandle) => void;
  prefetch: (href: string) => void;
};

export function scheduleIdlePrefetches(
  hrefs: readonly string[],
  runtime: IdlePrefetchRuntime,
): { cancel: () => void } {
  const queue = Array.from(new Set(hrefs));
  let active = true;
  let handle: IdleHandle | null = null;

  const scheduleNext = () => {
    if (!active || queue.length === 0) return;
    handle = runtime.scheduleIdle(() => {
      handle = null;
      if (!active) return;
      const href = queue.shift();
      if (href) runtime.prefetch(href);
      scheduleNext();
    });
  };

  scheduleNext();
  return {
    cancel() {
      active = false;
      if (handle !== null) runtime.cancelIdle(handle);
      handle = null;
    },
  };
}
