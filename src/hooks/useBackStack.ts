import { useEffect, useRef } from 'react';

interface StackEntry {
  id: string;
  close: () => void;
}

const backStack: StackEntry[] = [];
let popstateInstalled = false;
let suppressNextPop = 0;

function onGlobalPopState() {
  if (suppressNextPop > 0) {
    suppressNextPop -= 1;
    return;
  }
  const top = backStack.pop();
  if (top) {
    top.close();
  }
}

function ensurePopStateListener() {
  if (popstateInstalled || typeof window === 'undefined') return;
  window.addEventListener('popstate', onGlobalPopState);
  popstateInstalled = true;
}

/**
 * Registers a LIFO back-button handler while `active` is true.
 * Pressing the phone/browser Back button closes the topmost open modal/sheet
 * instead of navigating away from the app.
 */
export function useBackButton(active: boolean, onClose: () => void, keyPrefix = 'overlay') {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active || typeof window === 'undefined') return;
    ensurePopStateListener();

    const id = `${keyPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const entry: StackEntry = {
      id,
      close: () => onCloseRef.current(),
    };

    backStack.push(entry);
    window.history.pushState({ __srcBackId: id }, '');

    return () => {
      const idx = backStack.findIndex((item) => item.id === id);
      if (idx !== -1) {
        // Closed programmatically (not by Back button); pop our pushed history entry cleanly
        backStack.splice(idx, 1);
        const currentState = window.history.state as { __srcBackId?: string } | null;
        if (currentState?.__srcBackId === id) {
          suppressNextPop += 1;
          window.history.back();
        }
      }
    };
  }, [active, keyPrefix]);
}
