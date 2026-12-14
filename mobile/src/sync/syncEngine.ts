import * as Crypto from 'expo-crypto';
import yaml from 'js-yaml';
import {
  DeadlineItem,
  FileEntry,
  LibraryFolder,
  LibraryHighlight,
  LibraryIndex,
  LibraryPaper,
  Project,
  QuickNote,
  SyncConfig,
  SyncManifest,
  SyncReport,
} from '../types';
import {
  deleteLocalFile,
  ensureParentDir,
  listLocalMetadataFiles,
  localUriFor,
  readLocalText,
  writeLocalText,
} from '../storage/workspace';
import { WebDAVClient } from './webdavClient';

const MANIFEST_FILE = 'shoko-manifest.json';
const LOCAL_STATE_FILE = '.shoko-sync-state.json';

function emptyManifest(): SyncManifest {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    files: {},
  };
}

async function hashText(content: string): Promise<FileEntry> {
  const sha256 = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    content
  );
  return {
    sha256,
    size: new TextEncoder().encode(content).length,
    updatedAt: new Date().toISOString(),
    kind: 'metadata',
  };
}

function contentTypeFor(rel: string): string {
  const lower = rel.toLowerCase();
  if (lower.endsWith('.json')) return 'application/json';
  if (lower.endsWith('.yaml') || lower.endsWith('.yml')) return 'text/yaml; charset=utf-8';
  if (lower.endsWith('.md')) return 'text/markdown; charset=utf-8';
  return 'application/octet-stream';
}

async function loadLocalState(): Promise<SyncManifest> {
  const raw = await readLocalText(LOCAL_STATE_FILE);
  if (!raw) return emptyManifest();
  try {
    const parsed = JSON.parse(raw) as SyncManifest;
    return {
      version: parsed.version || 1,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
      files: parsed.files || {},
    };
  } catch {
    return emptyManifest();
  }
}

async function saveLocalState(manifest: SyncManifest): Promise<void> {
  await writeLocalText(LOCAL_STATE_FILE, JSON.stringify(manifest, null, 2));
}

function mergeLibraryIndex(localText: string, remoteText: string): string | null {
  try {
    const loc = (yaml.load(localText) as Partial<LibraryIndex>) || {};
    const rem = (yaml.load(remoteText) as Partial<LibraryIndex>) || {};

    const folderMap = new Map<string, LibraryFolder>();
    for (const f of rem.folders || []) folderMap.set(f.id, f);
    for (const f of loc.folders || []) folderMap.set(f.id, f);

    const paperMap = new Map<string, LibraryPaper>();
    for (const p of rem.papers || []) paperMap.set(p.id, p);
    for (const p of loc.papers || []) {
      const existing = paperMap.get(p.id);
      if (!existing || (p.updated_at || '') >= (existing.updated_at || '')) {
        paperMap.set(p.id, p);
      }
    }

    const merged: LibraryIndex = {
      folders: Array.from(folderMap.values()).sort((a, b) => a.id.localeCompare(b.id)),
      papers: Array.from(paperMap.values()).sort((a, b) =>
        (b.added_at || '').localeCompare(a.added_at || '')
      ),
    };
    return yaml.dump(merged, { lineWidth: -1, noRefs: true });
  } catch {
    return null;
  }
}

function mergeHighlights(localText: string, remoteText: string): string | null {
  try {
    const loc = (yaml.load(localText) as LibraryHighlight[]) || [];
    const rem = (yaml.load(remoteText) as LibraryHighlight[]) || [];
    const map = new Map<string, LibraryHighlight>();
    for (const h of rem) map.set(h.id, h);
    for (const h of loc) map.set(h.id, h);
    const merged = Array.from(map.values()).sort((a, b) =>
      a.page !== b.page ? a.page - b.page : (a.created_at || '').localeCompare(b.created_at || '')
    );
    return yaml.dump(merged, { lineWidth: -1, noRefs: true });
  } catch {
    return null;
  }
}

function mergeProjectYAML(localText: string, remoteText: string): string | null {
  try {
    const loc = yaml.load(localText) as Project;
    const rem = yaml.load(remoteText) as Project;
    if (!loc || !rem) return null;

    const base = (loc.updated_at || '') >= (rem.updated_at || '') ? { ...loc } : { ...rem };
    const other = (loc.updated_at || '') >= (rem.updated_at || '') ? rem : loc;

    const noteMap = new Map<string, QuickNote>();
    for (const n of other.quick_notes || []) noteMap.set(n.id, n);
    for (const n of base.quick_notes || []) noteMap.set(n.id, n);
    base.quick_notes = Array.from(noteMap.values()).sort((a, b) =>
      (b.created_at || '').localeCompare(a.created_at || '')
    );

    const dlMap = new Map<string, DeadlineItem>();
    for (const d of other.deadlines || []) dlMap.set(d.id, d);
    for (const d of base.deadlines || []) dlMap.set(d.id, d);
    base.deadlines = Array.from(dlMap.values()).sort((a, b) => a.date.localeCompare(b.date));
    base.updated_at = new Date().toISOString();

    return yaml.dump(base, { lineWidth: -1, noRefs: true });
  } catch {
    return null;
  }
}

export async function verifyWebDAVSync(cfg: SyncConfig): Promise<string> {
  const client = new WebDAVClient(cfg);
  return client.verify();
}

/**
 * Two-way 3-way sync of all Shoko metadata (projects, library index, annotations).
 * PDFs are preserved in the manifest and downloaded on-demand via downloadPDFOnDemand.
 */
export async function syncWorkspaceMobile(cfg: SyncConfig): Promise<SyncReport> {
  const report: SyncReport = {
    uploaded: 0,
    downloaded: 0,
    merged: 0,
    deleted: 0,
    skipped: 0,
    syncedAt: new Date().toISOString(),
    warnings: [],
  };

  const client = new WebDAVClient(cfg);
  await client.verify();

  const baseManifest = await loadLocalState();

  let remoteManifest = emptyManifest();
  const remoteRaw = await client.getText(MANIFEST_FILE);
  if (remoteRaw.found && remoteRaw.text.trim()) {
    const parsed = JSON.parse(remoteRaw.text) as SyncManifest;
    remoteManifest = {
      version: parsed.version || 1,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
      files: parsed.files || {},
    };
  }

  // Scan local metadata files
  const localPaths = await listLocalMetadataFiles();
  const localFiles: Record<string, { entry: FileEntry; text: string }> = {};
  for (const rel of localPaths) {
    const text = await readLocalText(rel);
    if (text === null) continue;
    localFiles[rel] = { entry: await hashText(text), text };
  }

  // Union of metadata paths (ignore kind === 'pdf' during bulk sync; preserve them in manifest)
  const pathSet = new Set<string>(Object.keys(localFiles));
  for (const [p, entry] of Object.entries(remoteManifest.files)) {
    if (entry.kind !== 'pdf') pathSet.add(p);
  }
  for (const [p, entry] of Object.entries(baseManifest.files)) {
    if (entry.kind !== 'pdf') pathSet.add(p);
  }

  const nextManifest: SyncManifest = {
    version: 1,
    updatedAt: new Date().toISOString(),
    files: { ...remoteManifest.files },
  };

  const sortedPaths = Array.from(pathSet).sort();
  for (const rel of sortedPaths) {
    const loc = localFiles[rel];
    const rem = remoteManifest.files[rel];
    const base = baseManifest.files[rel];

    try {
      if (loc && rem && loc.entry.sha256 === rem.sha256) {
        nextManifest.files[rel] = loc.entry;
        report.skipped++;
      } else if (loc && !rem) {
        if (base && loc.entry.sha256 === base.sha256) {
          await deleteLocalFile(rel);
          delete nextManifest.files[rel];
          report.deleted++;
        } else {
          await client.putText(rel, loc.text, contentTypeFor(rel));
          nextManifest.files[rel] = loc.entry;
          report.uploaded++;
        }
      } else if (!loc && rem) {
        if (base && rem.sha256 === base.sha256) {
          await client.deleteFile(rel);
          delete nextManifest.files[rel];
          report.deleted++;
        } else {
          const fetched = await client.getText(rel);
          if (fetched.found) {
            await writeLocalText(rel, fetched.text);
            nextManifest.files[rel] = rem;
            report.downloaded++;
          }
        }
      } else if (loc && rem) {
        const locChanged = !base || loc.entry.sha256 !== base.sha256;
        const remChanged = !base || rem.sha256 !== base.sha256;

        if (locChanged && !remChanged) {
          await client.putText(rel, loc.text, contentTypeFor(rel));
          nextManifest.files[rel] = loc.entry;
          report.uploaded++;
        } else if (!locChanged && remChanged) {
          const fetched = await client.getText(rel);
          if (fetched.found) {
            await writeLocalText(rel, fetched.text);
            nextManifest.files[rel] = rem;
            report.downloaded++;
          }
        } else {
          // Conflict -> smart merge for known YAML files, else LWW
          const fetched = await client.getText(rel);
          const remoteText = fetched.text;
          let mergedText: string | null = null;
          if (rel === 'library/index.yaml') {
            mergedText = mergeLibraryIndex(loc.text, remoteText);
          } else if (rel.startsWith('library/annotations/') && rel.endsWith('.yaml')) {
            mergedText = mergeHighlights(loc.text, remoteText);
          } else if (rel.startsWith('projects/') && rel.endsWith('/project.yaml')) {
            mergedText = mergeProjectYAML(loc.text, remoteText);
          }

          if (mergedText !== null) {
            await writeLocalText(rel, mergedText);
            await client.putText(rel, mergedText, contentTypeFor(rel));
            nextManifest.files[rel] = await hashText(mergedText);
            report.merged++;
          } else if (loc.entry.updatedAt >= rem.updatedAt) {
            await client.putText(rel, loc.text, contentTypeFor(rel));
            nextManifest.files[rel] = loc.entry;
            report.uploaded++;
          } else {
            await writeLocalText(rel, remoteText);
            nextManifest.files[rel] = rem;
            report.downloaded++;
          }
        }
      }
    } catch (err: any) {
      report.warnings.push(`${rel}: ${err?.message || String(err)}`);
    }
  }

  const now = new Date().toISOString();
  nextManifest.updatedAt = now;
  await client.putText(MANIFEST_FILE, JSON.stringify(nextManifest, null, 2), 'application/json');
  await saveLocalState(nextManifest);

  report.syncedAt = now;
  return report;
}

/**
 * Downloads a paper's PDF from WebDAV on-demand into local storage and returns its file:// URI.
 */
export async function downloadPDFOnDemand(cfg: SyncConfig, pdfFile: string): Promise<string> {
  const rel = `library/pdfs/${pdfFile}`;
  await ensureParentDir(rel);
  const dest = localUriFor(rel);
  const client = new WebDAVClient(cfg);
  return client.downloadBinaryTo(rel, dest);
}
