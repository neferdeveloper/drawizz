export interface SyncHostInfo {
  port: number;
  code: string;
  ips: string[];
}

export interface DiscoveredHost {
  address: string;
  name: string;
}

export interface PeerBoard {
  id: string;
  name: string;
  updatedAt: string;
  elementCount: number;
}

export function isDesktopShell(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function invokeCommand<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isDesktopShell()) throw new Error('app-required');
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(command, args);
}

/** What peers sent since the last look, and who paired last. */
export interface SyncNews {
  incoming: string[];
  appends: string[];
  peer: string | null;
}

export async function hostSyncStart(payload: string, boards: string, trustedNetwork: boolean): Promise<SyncHostInfo> {
  return invokeCommand<SyncHostInfo>('sync_start', { payload, boards, trustedNetwork });
}

export async function hostSyncCodeActive(): Promise<boolean> {
  return invokeCommand<boolean>('sync_code_active');
}

export async function syncDisconnect(): Promise<void> {
  return invokeCommand<void>('sync_disconnect');
}

export async function hostSyncSetPayload(payload: string): Promise<void> {
  await invokeCommand<void>('sync_set_payload', { payload });
}

export async function hostSyncSetBoards(boards: string): Promise<void> {
  await invokeCommand<void>('sync_set_boards', { boards });
}

export async function hostSyncPoll(): Promise<SyncNews> {
  return invokeCommand<SyncNews>('sync_poll');
}

export async function hostSyncStop(): Promise<void> {
  await invokeCommand<void>('sync_stop');
}

export async function syncPull(address: string, code: string, trustedNetwork: boolean): Promise<string> {
  return invokeCommand<string>('sync_pull', { url: address, code, trustedNetwork });
}

export async function syncPush(address: string, code: string, payload: string, trustedNetwork: boolean): Promise<void> {
  await invokeCommand<void>('sync_push', { url: address, code, payload, trustedNetwork });
}

/** Broadcasts on the LAN and returns every Drawizz host that answered. */
export async function syncDiscover(trustedNetwork: boolean): Promise<DiscoveredHost[]> {
  return invokeCommand<DiscoveredHost[]>('sync_discover', { trustedNetwork });
}

/** The host's name (empty on older versions) and its boards. */
export async function syncListBoards(
  address: string,
  code: string,
  trustedNetwork: boolean,
): Promise<{ device: string; boards: PeerBoard[] }> {
  const raw = await invokeCommand<string>('sync_list_boards', { url: address, code, trustedNetwork });
  const parsed = JSON.parse(raw) as { device?: unknown; boards?: unknown };
  const list: unknown[] = Array.isArray(parsed.boards) ? parsed.boards : [];
  return {
    device: typeof parsed.device === 'string' ? parsed.device : '',
    boards: list.filter((entry): entry is PeerBoard => {
      if (!entry || typeof entry !== 'object') return false;
      const board = entry as Partial<PeerBoard>;
      return (
        typeof board.id === 'string' &&
        typeof board.name === 'string' &&
        typeof board.updatedAt === 'string'
      );
    }),
  };
}

/** Sends one board's content to a named board on the host. */
export async function syncAppend(
  address: string,
  code: string,
  payload: string,
  trustedNetwork: boolean,
): Promise<void> {
  await invokeCommand<void>('sync_append', { url: address, code, payload, trustedNetwork });
}

/** Opens the board data folder or the install folder in File Explorer. */
export async function openAppFolder(which: 'data' | 'install'): Promise<boolean> {
  try {
    await invokeCommand<void>('open_app_folder', { which });
    return true;
  } catch {
    return false;
  }
}

export interface CacheInfo {
  cacheBytes: number;
  totalBytes: number;
}

/** Reports how much of the app data folder is disposable cache. */
export async function appCacheInfo(): Promise<CacheInfo | null> {
  if (!isDesktopShell()) return null;
  try {
    return await invokeCommand<CacheInfo>('app_cache_info');
  } catch {
    return null;
  }
}

/**
 * Deletes WebView caches only — boards and preferences live in other folders and are
 * never touched. Returns the number of bytes actually freed.
 */
export async function clearAppCache(): Promise<number | null> {
  if (!isDesktopShell()) return null;
  try {
    return await invokeCommand<number>('clear_app_cache');
  } catch {
    return null;
  }
}

export interface StartupFile {
  name: string;
  text: string;
}

/**
 * Reads the `.drawizz` file the app was launched with, so double-clicking a board opens
 * it. Returns null when the app started normally.
 */
export async function takeStartupFile(): Promise<StartupFile | null> {
  if (!isDesktopShell()) return null;
  try {
    const value = await invokeCommand<StartupFile | null>('take_startup_file');
    if (!value || typeof value.text !== 'string') return null;
    return value;
  } catch {
    return null;
  }
}

/** Calls back when a board file is opened while the app is already running (macOS). */
export async function onBoardFileOpened(callback: () => void): Promise<() => void> {
  if (!isDesktopShell()) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  return listen('open-board-file', callback);
}

export function syncErrorKey(error: unknown): string | null {
  const message = error instanceof Error ? error.message : String(error);
  if (
    message.includes('unreachable') ||
    message.includes('bad-address') ||
    message.includes('bad-code') ||
    message.includes('unauthorized') ||
    message.includes('not-found') ||
    message.includes('too-large') ||
    message.includes('server-error') ||
    message.includes('invalid-bundle')
  ) {
    const code = [
      'unreachable',
      'bad-address',
      'bad-code',
      'unauthorized',
      'not-found',
      'too-large',
      'server-error',
      'invalid-bundle',
    ].find((candidate) => message.includes(candidate));
    if (code) return `sync.error.${code}`;
  }
  return null;
}
