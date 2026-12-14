import * as FileSystem from 'expo-file-system/legacy';
import { SyncConfig } from '../types';

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';

function encodeBase64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let output = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (a << 16) | (b << 8) | c;
    output += BASE64_CHARS[(triplet >> 18) & 63];
    output += BASE64_CHARS[(triplet >> 12) & 63];
    output += i + 1 < bytes.length ? BASE64_CHARS[(triplet >> 6) & 63] : '=';
    output += i + 2 < bytes.length ? BASE64_CHARS[triplet & 63] : '=';
  }
  return output;
}

export function normalizeWebDAVBase(raw: string): string {
  let u = raw.trim();
  if (!u) return '';
  if (!u.startsWith('http://') && !u.startsWith('https://')) {
    u = 'https://' + u;
  }
  return u.replace(/\/+$/, '');
}

export class WebDAVClient {
  readonly baseURL: string;
  private readonly authHeader?: string;

  constructor(cfg: SyncConfig) {
    this.baseURL = normalizeWebDAVBase(cfg.url);
    if (!this.baseURL) {
      throw new Error('WebDAV URL is empty');
    }
    if (cfg.username || cfg.password) {
      this.authHeader = 'Basic ' + encodeBase64(`${cfg.username.trim()}:${cfg.password}`);
    }
  }

  targetURL(rel: string): string {
    const cleaned = rel.replace(/^\/+/, '').replace(/\/+$/, '');
    if (!cleaned || cleaned === '.') return `${this.baseURL}/`;
    const encoded = cleaned
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    return `${this.baseURL}/${encoded}`;
  }

  private headers(extra?: Record<string, string>): Record<string, string> {
    const h: Record<string, string> = { ...(extra || {}) };
    if (this.authHeader) {
      h['Authorization'] = this.authHeader;
    }
    return h;
  }

  async verify(): Promise<string> {
    const res = await fetch(`${this.baseURL}/`, {
      method: 'PROPFIND',
      headers: this.headers({ Depth: '0' }),
    });
    if (res.status === 200 || res.status === 207) {
      return `Connected to ${this.baseURL}/`;
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error(`Authentication failed (HTTP ${res.status}) — check username and password.`);
    }
    if (res.status === 404) {
      await this.ensureDir('');
      return `Created & connected to ${this.baseURL}/`;
    }
    throw new Error(`Unexpected HTTP ${res.status} from ${this.baseURL}/`);
  }

  async ensureDir(relDir: string): Promise<void> {
    const trimmed = relDir.replace(/^\/+/, '').replace(/\/+$/, '');
    if (!trimmed || trimmed === '.') {
      const res = await fetch(`${this.baseURL}/`, {
        method: 'MKCOL',
        headers: this.headers(),
      });
      if (res.status === 201 || res.status === 405 || res.status === 200) return;
      throw new Error(`MKCOL root failed (HTTP ${res.status})`);
    }

    const parts = trimmed.split('/');
    let cur = '';
    for (const p of parts) {
      cur = cur ? `${cur}/${p}` : p;
      const res = await fetch(`${this.targetURL(cur)}/`, {
        method: 'MKCOL',
        headers: this.headers(),
      });
      if (res.status === 201 || res.status === 405 || res.status === 200 || res.status === 301) {
        continue;
      }
      throw new Error(`MKCOL ${cur} failed (HTTP ${res.status})`);
    }
  }

  async getText(rel: string): Promise<{ found: boolean; text: string }> {
    const res = await fetch(this.targetURL(rel), {
      method: 'GET',
      headers: this.headers(),
    });
    if (res.status === 404) {
      return { found: false, text: '' };
    }
    if (!res.ok) {
      throw new Error(`GET ${rel} failed (HTTP ${res.status})`);
    }
    return { found: true, text: await res.text() };
  }

  async putText(rel: string, content: string, contentType = 'text/plain; charset=utf-8'): Promise<void> {
    const idx = rel.lastIndexOf('/');
    if (idx > 0) {
      await this.ensureDir(rel.slice(0, idx));
    }
    const res = await fetch(this.targetURL(rel), {
      method: 'PUT',
      headers: this.headers({ 'Content-Type': contentType }),
      body: content,
    });
    if (!res.ok) {
      throw new Error(`PUT ${rel} failed (HTTP ${res.status})`);
    }
  }

  async deleteFile(rel: string): Promise<void> {
    const res = await fetch(this.targetURL(rel), {
      method: 'DELETE',
      headers: this.headers(),
    });
    if (res.status === 404 || res.ok) return;
    throw new Error(`DELETE ${rel} failed (HTTP ${res.status})`);
  }

  async downloadBinaryTo(rel: string, localUri: string): Promise<string> {
    const result = await FileSystem.downloadAsync(this.targetURL(rel), localUri, {
      headers: this.headers(),
    });
    if (result.status < 200 || result.status >= 300) {
      throw new Error(`Failed to download ${rel} (HTTP ${result.status})`);
    }
    return result.uri;
  }
}
