export interface Category {
  id: string;
  name: string;
}

export interface AppConfig {
  dataDir: string;
  zoteroApiUrl: string;
  zoteroDbPath: string;
  webdavUrl?: string;
  webdavUsername?: string;
  webdavPassword?: string;
  syncWebdavUrl?: string;
  syncWebdavUsername?: string;
  syncWebdavPassword?: string;
  syncIncludePdfs?: boolean;
  lastSyncAt?: string;
  categories?: Category[];
}

export interface WorkspaceSyncReport {
  uploaded: number;
  downloaded: number;
  merged: number;
  deleted: number;
  skipped: number;
  syncedAt: string;
  warnings?: string[];
}

export interface ProjectLinks {
  overleafUrl: string;
  zoteroCollection: string;
  repoUrl: string;
  dataUrl: string;
}

export interface Dataset {
  id: string;
  name: string;
  domain?: string;
  splitInfo?: string;
  url?: string;
  localPath?: string;
  citeKey?: string;
  description: string;
}

export interface MetricDef {
  id: string;
  name: string;
  higherIsBetter: boolean;
  unit: string;
}

export interface QuickNote {
  id: string;
  content: string;
  rqId?: string;
  color?: string; // yellow | sky | sage | rose
  pinned?: boolean;
  createdAt: string;
}

export interface DeadlineItem {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  color: string; // red | amber | blue | emerald
  note?: string;
}

export interface Project {
  slug: string;
  categoryId?: string;
  title: string;
  objective: string;
  venue: string;
  deadline: string;
  status: string;
  links: ProjectLinks;
  datasets: Dataset[];
  metrics: MetricDef[];
  quickNotes?: QuickNote[];
  deadlines?: DeadlineItem[];
  createdAt: string;
  updatedAt: string;
}

export interface ResearchQuestion {
  id: string;
  title: string;
  description: string;
  status: string; // open | investigating | answered
  conclusion: string;
}

export interface PaperNote {
  id: string;
  kind: string; // idea | evidence | gap | thought | highlight
  content: string;
  comment?: string;
  page?: string;
  rqIds?: string[];
  zoteroKey?: string;
  pdfPageUri?: string;
  createdAt?: string;
}

export interface LiteratureItem {
  id: string;
  libraryPaperId?: string;
  zoteroKey: string;
  pdfAttachKey?: string;
  pdfUri?: string;
  citeKey: string;
  title: string;
  authors: string;
  year: string;
  venue: string;
  doi: string;
  url: string;
  zoteroUri: string;
  role: string; // motivation | gap | baseline | method | dataset
  rqIds: string[];
  summary: string;
  limitations?: string;
  evidenceQuote: string;
  notes?: PaperNote[];
  tags: string[];
  addedAt: string;
}

export interface BaselineResult {
  datasetId: string;
  metricId: string;
  value: number;
  source: string; // reported | reproduced | experiment
  experimentId: string;
}

export interface Baseline {
  id: string;
  name: string;
  paperId: string;
  citeKey: string;
  year: string;
  isOurs: boolean;
  notes: string;
  results: BaselineResult[];
}

export interface Experiment {
  id: string;
  name: string;
  status: string; // planned | running | done | abandoned
  rqIds: string[];
  datasetId: string;
  methodName: string;
  isOurs: boolean;
  starred: boolean;
  hyperparams: Record<string, string>;
  metrics: Record<string, number>;
  takeaway: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface DraftSection {
  id: string;
  name: string;
  status: string; // todo | writing | done
  rqIds: string[];
  assets?: string;
  notes: string;
}

export interface DraftTodo {
  id: string;
  text: string;
  done: boolean;
  createdAt?: string;
}

export interface DraftRevision {
  id: string;
  label: string;
  date: string;
  note: string;
}

export interface Draft {
  id: string;
  title: string;
  kind: string; // main | appendix | rebuttal | slides
  overleafUrl: string;
  pageLimit?: string;
  status: string; // outlining | drafting | review | submitted | rebuttal
  sections: DraftSection[];
  todos?: DraftTodo[];
  revisions: DraftRevision[];
  updatedAt: string;
}

export interface ProjectBundle {
  project: Project;
  rqs: ResearchQuestion[];
  literature: LiteratureItem[];
  baselines: Baseline[];
  experiments: Experiment[];
  drafts: Draft[];
  matrix?: ComparisonMatrix;
}

export interface MatrixCell {
  hasValue: boolean;
  value: number;
  source?: string;
  experimentId?: string;
  isBest: boolean;
  isSecondBest: boolean;
}

export interface MatrixRow {
  id: string;
  name: string;
  citeKey?: string;
  year?: string;
  isOurs: boolean;
  cells: Record<string, MatrixCell>;
}

export interface ComparisonMatrix {
  datasets: Dataset[];
  metrics: MetricDef[];
  rows: MatrixRow[];
}

export interface ZoteroCollection {
  id: number;
  key: string;
  name: string;
  parentId?: number;
  parentKey?: string;
  depth?: number;
  fullPath?: string;
}

export interface ZoteroEntry {
  itemId: number;
  key: string;
  itemType: string;
  title: string;
  authors: string;
  year: string;
  venue: string;
  doi: string;
  url: string;
  citeKey: string;
  zoteroUri: string;
  tags: string[];
  collectionIds: number[];
}

export interface ZoteroStatus {
  connected: boolean;
  mode?: string;
  apiUrl?: string;
  dbPath: string;
  itemCount: number;
  collectionCount: number;
  error?: string;
}

export interface ZoteroPaperDetails {
  pdfAttachKey?: string;
  pdfUri?: string;
  annotations: PaperNote[];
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
  color: string; // yellow | sky | emerald | rose
  kind: string;  // highlight | idea | evidence | gap | thought
  rects?: HighlightRect[];
  createdAt: string;
}

export interface LibraryFolder {
  id: string;
  name: string;
  parentId?: string;
}

export interface LibraryPaper {
  id: string;
  folderId?: string;
  citeKey: string;
  itemType: string; // article | inproceedings | misc | book
  title: string;
  authors: string;
  year: string;
  venue?: string;
  publisher?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  issn?: string;
  language?: string;
  doi?: string;
  arxivId?: string;
  url?: string;
  abstract?: string;
  summary?: string;
  limitations?: string;
  bibtex?: string;
  pdfFile?: string;
  zoteroKey?: string;
  tags: string[];
  addedAt: string;
  updatedAt: string;
}

export interface LibraryIndex {
  folders: LibraryFolder[];
  papers: LibraryPaper[];
}

export interface LatexDoc {
  id: string;
  projectSlug?: string;
  title: string;
  mainFile: string;
  template?: string;
  tags?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface LatexVersion {
  id: string;
  label: string;
  note?: string;
  auto?: boolean;
  hash?: string;
  files: string[];
  createdAt: string;
}

export interface LatexFileNode {
  path: string;
  name: string;
  isDir: boolean;
  size: number;
}

export interface LatexCompileResult {
  ok: boolean;
  pdfFile?: string;
  log: string;
  engine: string;
  durationMs: number;
}

export type ActiveTab = 'overview' | 'literature' | 'datasets' | 'experiments' | 'matrix' | 'drafts';
