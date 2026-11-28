import { useState, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import type { Access } from './workspace';

export function useDeviceLock(access: Access | null) {
  const [unlocked, setUnlocked] = useState(!access?.requiresDeviceUnlock);
  const [covered, setCovered] = useState(false);
  const [busy, setBusy] = useState(false);
  const backgroundAt = useRef<number | null>(null);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        backgroundAt.current ??= Date.now();
        setCovered(true);
        return;
      }
      const elapsed = backgroundAt.current === null ? 0 : Date.now() - backgroundAt.current;
      backgroundAt.current = null;
      setCovered(false);
      if ((elapsed < 0 || elapsed >= 5 * 60 * 1000) && access?.requiresDeviceUnlock) setUnlocked(false);
    });
    return () => {
      subscription.remove();
    };
  }, [access]);
  async function unlock() {
    if (!access) return;
    setBusy(true);
    try {
      setUnlocked(await access.unlock());
    } finally {
      setBusy(false);
    }
  }
  return { unlocked, covered, busy, unlock };
}
