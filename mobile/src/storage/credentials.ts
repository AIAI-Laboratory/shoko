import * as SecureStore from 'expo-secure-store';
import { SyncConfig } from '../types';

const SYNC_CONFIG_KEY = 'shoko_webdav_sync_config_v1';

export async function loadSyncConfig(): Promise<SyncConfig> {
  try {
    const raw = await SecureStore.getItemAsync(SYNC_CONFIG_KEY);
    if (!raw) {
      return { url: '', username: '', password: '' };
    }
    const parsed = JSON.parse(raw) as Partial<SyncConfig>;
    return {
      url: parsed.url || '',
      username: parsed.username || '',
      password: parsed.password || '',
      lastSyncAt: parsed.lastSyncAt,
    };
  } catch {
    return { url: '', username: '', password: '' };
  }
}

export async function saveSyncConfig(cfg: SyncConfig): Promise<void> {
  await SecureStore.setItemAsync(SYNC_CONFIG_KEY, JSON.stringify(cfg));
}
