// Domain types mirroring Go internal/models/models.go (YAML snake_case fields)

export interface SyncConfig {
  url: string;
  username: string;
  password: string;
  lastSyncAt?: string;
}

export interface FileEntry {
  sha256: string;
  size: number;
  updatedAt: string;
  kind: 'metadata' | 'pdf';
}

export interface SyncManifest {
  version: number;
  updatedAt: string;
  files: Record<string, FileEntry>;
}

export interface SyncReport {
  uploaded: number;
  downloaded: number;
  merged: number;
  deleted: number;
  skipped: number;
  syncedAt: string;
  warnings: string[];
}

export interface LibraryFolder {
  id: string;
  name: string;
  parent_id?: string;
}

export interface LibraryPaper {
  id: string;
  folder_id?: string;
  cite_key: string;
  item_type?: string;
  title: string;
  authors: string;
  year: string;
  venue?: string;
  publisher?: string;
  doi?: string;
  arxiv_id?: string;
  url?: string;
  abstract?: string;
  summary?: string;
  limitations?: string;
  bibtex?: string;
  pdf_file?: string;
  zotero_key?: string;
  tags?: string[];
  added_at: string;
  updated_at: string;
}

export interface LibraryIndex {
  folders: LibraryFolder[];
  papers: LibraryPaper[];
}

export interface HighlightRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LibraryHighlight {
  id: string;
  page: number;
  text: string;
  comment?: string;
  color: 'yellow' | 'sky' | 'emerald' | 'rose' | string;
  kind: 'highlight' | 'idea' | 'evidence' | 'gap' | 'thought' | string;
  rects?: HighlightRect[];
  created_at: string;
}

export interface QuickNote {
  id: string;
  content: string;
  rq_id?: string;
  color?: 'yellow' | 'sky' | 'sage' | 'rose' | string;
  pinned?: boolean;
  created_at: string;
}

export interface DeadlineItem {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  color: 'red' | 'amber' | 'blue' | 'emerald' | string;
  note?: string;
}

export interface Project {
  slug: string;
  category_id?: string;
  title: string;
  objective?: string;
  venue?: string;
  deadline?: string;
  status: string;
  quick_notes?: QuickNote[];
  deadlines?: DeadlineItem[];
  created_at?: string;
  updated_at?: string;
}

export interface ResearchQuestion {
  id: string;
  title: string;
  description?: string;
  status: string;
  conclusion?: string;
}

export interface Experiment {
  id: string;
  name: string;
  status: string;
  rq_ids?: string[];
  dataset_id?: string;
  method_name?: string;
  is_ours?: boolean;
  starred?: boolean;
  metrics?: Record<string, number>;
  takeaway?: string;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

export interface ProjectOverview {
  project: Project;
  rqs: ResearchQuestion[];
  experiments: Experiment[];
}
