import { AppState } from 'react-native';
import { addNetworkStateListener } from 'expo-network';
import { reportError } from '../reportError';
interface SchedulerOptions {
  readonly baseDelayMs?: number;
  readonly steadyDelayMs?: number;
  readonly maxDelayMs?: number;
  readonly random?: () => number;
}
export function scheduleSync(run: () => Promise<boolean>, options: SchedulerOptions = {}) {
  const base = options.baseDelayMs ?? 1000,
    steady = options.steadyDelayMs ?? 300000;
  const max = options.maxDelayMs ?? 300000,
    random = options.random ?? Math.random;
  let stopped = false,
    attempt = 0,
    timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | undefined,
    requested = false;
  const plan = (delay: number) => {
    if (stopped) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(trigger, delay);
  };
  const trigger = () => {
    if (stopped) return;
    if (running) {
      requested = true;
      return;
    }
    if (timer) {
      clearTimeout(timer);
      timer = undefined;
    }
    running = (async () => {
      try {
        const idle = await run();
        attempt = idle ? 0 : Math.min(attempt + 1, 10);
        const retry = Math.min(max, base * 2 ** attempt) * (0.8 + random() * 0.4);
        plan(idle ? steady * (0.8 + random() * 0.4) : retry);
      } catch {
        reportError('sync.scheduler', 'run-failed');
        attempt = Math.min(attempt + 1, 10);
        plan(Math.min(max, base * 2 ** attempt));
      }
    })().finally(() => {
      running = undefined;
      if (requested) {
        requested = false;
        trigger();
      }
    });
  };
  const app = AppState.addEventListener('change', (state) => {
    if (state === 'active') trigger();
  });
  const network = addNetworkStateListener((state) => {
    if (state.isConnected) trigger();
  });
  trigger();
  return Object.assign(
    () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      app.remove();
      network.remove();
    },
    { request: trigger },
  );
}
