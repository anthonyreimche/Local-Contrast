// The local laplacian's pass takes about a second to build the first time, and
// the first enable would wait for it, so once Develop falls idle with a photo
// open and the module off, the extension asks core to build it ahead. It asks
// from here, not from the panel, which core leaves out while the module is off.

import { readParams } from "./params";
import { api } from "./rt";

// How long an ask to build ahead waits for the window to fall idle at most.
const WARM_WAIT_MS = 2000;

function whenIdle(fn: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(fn, { timeout: WARM_WAIT_MS });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(fn, WARM_WAIT_MS);
  return () => clearTimeout(id);
}

/** Starts watching Develop; the returned function stops it and drops a pending ask. */
export function prewarmWhileOff(): () => void {
  const develop = api.stores.useDevelopStore;
  let cancel: (() => void) | undefined;
  let asked: { photoId: string | null; on: boolean } | undefined;

  const watch = (): void => {
    const { photoId, paramBag } = develop.getState();
    const on = readParams(paramBag).on;
    if (asked && asked.photoId === photoId && asked.on === on) return;
    asked = { photoId, on };
    cancel?.();
    cancel = photoId && !on ? whenIdle(() => api.develop.prewarmStages()) : undefined;
  };

  watch();
  const unsubscribe = develop.subscribe(watch);
  return () => {
    unsubscribe();
    cancel?.();
  };
}
