export type AppVersionState =
  | { readonly status: 'not-configured' }
  | { readonly status: 'not-checked' }
  | { readonly status: 'unavailable' }
  | { readonly status: 'compatible'; readonly currentVersion: string }
  | { readonly status: 'update-required'; readonly currentVersion: string; readonly minimumVersion: string };

interface MinimumVersionSource {
  minimumVersion(): Promise<string>;
}

function versionParts(version: string) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Invalid application version.');
  return version.split('.').map(Number) as [number, number, number];
}

export function isVersionAtLeast(currentVersion: string, minimumVersion: string) {
  const [currentMajor, currentMinor, currentPatch] = versionParts(currentVersion);
  const [minimumMajor, minimumMinor, minimumPatch] = versionParts(minimumVersion);
  if (currentMajor !== minimumMajor) return currentMajor > minimumMajor;
  if (currentMinor !== minimumMinor) return currentMinor > minimumMinor;
  return currentPatch >= minimumPatch;
}

export class AppVersionGate {
  private state: AppVersionState;
  private readonly listeners = new Set<() => void>();
  private running: Promise<boolean> | null = null;

  constructor(
    private currentVersion: string,
    private source?: MinimumVersionSource,
  ) {
    this.state = source ? { status: 'unavailable' } : { status: 'not-configured' };
  }

  configure(currentVersion: string, source: MinimumVersionSource) {
    this.currentVersion = currentVersion;
    this.source = source;
    this.publish({ status: 'not-checked' });
  }

  getCurrentVersion() {
    return this.currentVersion;
  }

  getSnapshot = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private publish(next: AppVersionState) {
    if (JSON.stringify(this.state) === JSON.stringify(next)) return;
    this.state = next;
    for (const listener of this.listeners) listener();
  }

  refresh() {
    if (!this.source) return Promise.resolve(true);
    this.running ??= this.check().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async check() {
    try {
      const minimumVersion = await this.source?.minimumVersion();
      if (!minimumVersion) throw new Error('Missing minimum app version.');
      const compatible = isVersionAtLeast(this.currentVersion, minimumVersion);
      this.publish(
        compatible
          ? { status: 'compatible', currentVersion: this.currentVersion }
          : { status: 'update-required', currentVersion: this.currentVersion, minimumVersion },
      );
      return compatible;
    } catch {
      if (this.state.status !== 'update-required') this.publish({ status: 'unavailable' });
      return this.state.status !== 'update-required';
    }
  }
}
