import * as FileSystem from 'expo-file-system/legacy';
import yaml from 'js-yaml';
import {
  Experiment,
  LibraryHighlight,
  LibraryIndex,
  Project,
  ProjectOverview,
  ResearchQuestion,
} from '../types';

export const WORKSPACE_ROOT = `${FileSystem.documentDirectory}shoko/`;

export function localUriFor(rel: string): string {
  return `${WORKSPACE_ROOT}${rel.replace(/^\/+/, '')}`;
}

export async function ensureParentDir(rel: string): Promise<void> {
  const uri = localUriFor(rel);
  const idx = uri.lastIndexOf('/');
  if (idx <= 0) return;
  const dir = uri.slice(0, idx + 1);
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
}

export async function readLocalText(rel: string): Promise<string | null> {
  const uri = localUriFor(rel);
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists) return null;
  return FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.UTF8 });
}

export async function writeLocalText(rel: string, content: string): Promise<void> {
  await ensureParentDir(rel);
  await FileSystem.writeAsStringAsync(localUriFor(rel), content, {
    encoding: FileSystem.EncodingType.UTF8,
  });
}

export async function deleteLocalFile(rel: string): Promise<void> {
  const uri = localUriFor(rel);
  const info = await FileSystem.getInfoAsync(uri);
  if (info.exists) {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  }
}

export async function hasLocalPDF(pdfFile: string): Promise<boolean> {
  if (!pdfFile) return false;
  const info = await FileSystem.getInfoAsync(localUriFor(`library/pdfs/${pdfFile}`));
  return info.exists;
}

export async function loadLibraryIndex(): Promise<LibraryIndex> {
  const raw = await readLocalText('library/index.yaml');
  if (!raw) return { folders: [], papers: [] };
  try {
    const parsed = (yaml.load(raw) as Partial<LibraryIndex>) || {};
    return {
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
      papers: Array.isArray(parsed.papers) ? parsed.papers : [],
    };
  } catch {
    return { folders: [], papers: [] };
  }
}

export async function loadPaperHighlights(paperId: string): Promise<LibraryHighlight[]> {
  const raw = await readLocalText(`library/annotations/${paperId}.yaml`);
  if (!raw) return [];
  try {
    const parsed = yaml.load(raw);
    return Array.isArray(parsed) ? (parsed as LibraryHighlight[]) : [];
  } catch {
    return [];
  }
}

export async function savePaperHighlights(
  paperId: string,
  highlights: LibraryHighlight[]
): Promise<void> {
  const serialized = yaml.dump(highlights, { lineWidth: -1, noRefs: true });
  await writeLocalText(`library/annotations/${paperId}.yaml`, serialized);
}

function parseExperimentMarkdown(raw: string): Experiment | null {
  const trimmed = raw.trimStart();
  if (!trimmed.startsWith('---')) return null;
  const end = trimmed.indexOf('\n---', 3);
  if (end === -1) return null;
  const fm = trimmed.slice(3, end).trim();
  const body = trimmed.slice(end + 4).trim();
  try {
    const meta = (yaml.load(fm) as Partial<Experiment>) || {};
    if (!meta.id) return null;
    return {
      id: meta.id,
      name: meta.name || meta.id,
      status: meta.status || 'planned',
      rq_ids: meta.rq_ids,
      dataset_id: meta.dataset_id,
      method_name: meta.method_name,
      is_ours: meta.is_ours,
      starred: meta.starred,
      metrics: meta.metrics,
      takeaway: meta.takeaway,
      notes: body,
      created_at: meta.created_at,
      updated_at: meta.updated_at,
    };
  } catch {
    return null;
  }
}

export async function loadAllProjects(): Promise<ProjectOverview[]> {
  const projectsDir = localUriFor('projects');
  const info = await FileSystem.getInfoAsync(projectsDir);
  if (!info.exists || !info.isDirectory) return [];

  const slugs = await FileSystem.readDirectoryAsync(projectsDir);
  const results: ProjectOverview[] = [];

  for (const slug of slugs) {
    if (slug.startsWith('.')) continue;
    const projRaw = await readLocalText(`projects/${slug}/project.yaml`);
    if (!projRaw) continue;
    try {
      const project = yaml.load(projRaw) as Project;
      if (!project || !project.slug) continue;

      const rqsRaw = await readLocalText(`projects/${slug}/rqs.yaml`);
      const rqs = rqsRaw ? ((yaml.load(rqsRaw) as ResearchQuestion[]) || []) : [];

      const experiments: Experiment[] = [];
      const expDir = localUriFor(`projects/${slug}/experiments`);
      const expInfo = await FileSystem.getInfoAsync(expDir);
      if (expInfo.exists && expInfo.isDirectory) {
        const expFiles = await FileSystem.readDirectoryAsync(expDir);
        for (const f of expFiles) {
          if (!f.endsWith('.md')) continue;
          const expRaw = await readLocalText(`projects/${slug}/experiments/${f}`);
          if (!expRaw) continue;
          const parsed = parseExperimentMarkdown(expRaw);
          if (parsed) experiments.push(parsed);
        }
      }
      experiments.sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));

      results.push({
        project,
        rqs: Array.isArray(rqs) ? rqs : [],
        experiments,
      });
    } catch {
      // Skip malformed project file
    }
  }

  results.sort((a, b) =>
    (b.project.updated_at || '').localeCompare(a.project.updated_at || '')
  );
  return results;
}

export async function saveProject(project: Project): Promise<void> {
  const updated: Project = {
    ...project,
    updated_at: new Date().toISOString(),
  };
  const serialized = yaml.dump(updated, { lineWidth: -1, noRefs: true });
  await writeLocalText(`projects/${project.slug}/project.yaml`, serialized);
}

/**
 * Recursively lists all metadata files (YAML / MD) under local projects/ and library/.
 */
export async function listLocalMetadataFiles(): Promise<string[]> {
  const collected: string[] = [];

  async function walk(relDir: string): Promise<void> {
    const uri = localUriFor(relDir);
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists || !info.isDirectory) return;
    const entries = await FileSystem.readDirectoryAsync(uri);
    for (const name of entries) {
      if (name.startsWith('.')) continue;
      const rel = relDir ? `${relDir}/${name}` : name;
      const entryInfo = await FileSystem.getInfoAsync(localUriFor(rel));
      if (entryInfo.isDirectory) {
        if (rel === 'library/pdfs') continue; // PDFs handled on-demand
        await walk(rel);
      } else if (
        rel === 'library/index.yaml' ||
        (rel.startsWith('library/annotations/') && rel.endsWith('.yaml')) ||
        (rel.startsWith('projects/') &&
          (rel.endsWith('.yaml') || rel.endsWith('.yml') || rel.endsWith('.md')))
      ) {
        collected.push(rel);
      }
    }
  }

  await walk('projects');
  await walk('library');
  return collected.sort();
}
