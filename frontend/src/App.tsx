import React, { useEffect, useState } from 'react';
import {
  type LucideIcon,
  Plus,
  Settings,
  Trash2,
  X,
  ExternalLink,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  FileText,
  ChevronRight,
  ChevronDown,
  Edit3,
  Check,
  BookMarked,
  Search,
  FileCode2,
  ArrowLeft,
  History,
  RefreshCw,
  LayoutDashboard,
  BookOpenText,
  Database,
  FlaskConical,
  Table2,
  FilePenLine,
} from 'lucide-react';
import {
  ActiveTab,
  AppConfig,
  Baseline,
  Category,
  ComparisonMatrix,
  Draft,
  Experiment,
  LatexDoc,
  LibraryFolder,
  LibraryIndex,
  LiteratureItem,
  Project,
  ProjectBundle,
  ResearchQuestion,
  ZoteroStatus,
} from './types';
import {
  CreateLatexDoc,
  CreateProject,
  DeleteExperiment,
  DeleteLatexDoc,
  DeleteProject,
  GetConfig,
  GetLatexEngine,
  GetLibraryIndex,
  GetZoteroStatus,
  ListLatexDocs,
  ListProjects,
  LoadProjectBundle,
  OpenExternal,
  OpenProjectFolder,
  SaveBaselines,
  SaveConfig,
  SaveDrafts,
  SaveExperiment,
  SaveLibraryFolders,
  SaveLiterature,
  SaveProject,
  SaveRQs,
  SeedSampleProject,
  SyncAllFromZotero,
} from '../wailsjs/go/main/App';
import { OverviewTab } from './components/OverviewTab';
import { LiteratureTab } from './components/LiteratureTab';
import { DatasetsTab } from './components/DatasetsTab';
import { ExperimentsTab } from './components/ExperimentsTab';
import { MatrixTab } from './components/MatrixTab';
import { DraftsTab } from './components/DraftsTab';
const LibraryView = React.lazy(() =>
  import('./components/LibraryView').then((m) => ({ default: m.LibraryView }))
);
const LatexDashboard = React.lazy(() =>
  import('./components/LatexDashboard').then((m) => ({ default: m.LatexDashboard }))
);
const LatexWorkspace = React.lazy(() =>
  import('./components/LatexWorkspace').then((m) => ({ default: m.LatexWorkspace }))
);
const SettingsModal = React.lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
import { useAppUpdates } from './hooks/useAppUpdates';
import { isMacOS, shortcutModifier } from './utils/platform';
import { backdropMouseDown, useEscapeDismiss } from './hooks/useEscapeDismiss';
import { useConfirm } from './components/ConfirmProvider';
import { WindowToggleMaximise } from '../wailsjs/runtime/runtime';

const TAB_ORDER: ActiveTab[] = ['overview', 'literature', 'datasets', 'experiments', 'matrix', 'drafts'];

export default function App() {
  const confirm = useConfirm();
  const updates = useAppUpdates();
  const [config, setConfig] = useState<AppConfig>({
    dataDir: '',
    zoteroApiUrl: 'http://localhost:23119/api',
    zoteroDbPath: '',
    categories: [],
  });
  const [zoteroStatus, setZoteroStatus] = useState<ZoteroStatus | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>('');
  const [workspaceMode, setWorkspaceMode] = useState<'project' | 'library' | 'latex'>('project');
  const [libraryIndex, setLibraryIndex] = useState<LibraryIndex>({ folders: [], papers: [] });
  const [selectedLibFolder, setSelectedLibFolder] = useState<string>('__all__');
  const [selectedLibTag, setSelectedLibTag] = useState<string>('');
  const [tagFilterQuery, setTagFilterQuery] = useState<string>('');
  const [openLibTabIds, setOpenLibTabIds] = useState<string[]>([]);
  const [activeLibTab, setActiveLibTab] = useState<string>('__library__');
  const [collapsedLibFolders, setCollapsedLibFolders] = useState<Record<string, boolean>>({});
  const [creatingSubFolderParentId, setCreatingSubFolderParentId] = useState<string | null>(null);
  const [newLibFolderName, setNewLibFolderName] = useState('');
  const [syncingZoteroAll, setSyncingZoteroAll] = useState(false);

  // Built-in Overleaf-style LaTeX Workspace state
  const [latexEngine, setLatexEngine] = useState<string>('');
  const [latexDocs, setLatexDocs] = useState<LatexDoc[]>([]);
  const [selectedLatexDocId, setSelectedLatexDocId] = useState<string>(''); // '' = All Documents Dashboard
  const [historyTrigger, setHistoryTrigger] = useState(0);
  const [showLatexMenu, setShowLatexMenu] = useState(false);
  useEscapeDismiss(showLatexMenu, () => setShowLatexMenu(false));
  const [showNewLatex, setShowNewLatex] = useState(false);
  useEscapeDismiss(showNewLatex, () => setShowNewLatex(false));
  const [newLatexTitle, setNewLatexTitle] = useState('');
  const [newLatexTemplate, setNewLatexTemplate] = useState('conference');
  const [newLatexProjectSlug, setNewLatexProjectSlug] = useState('');
  const [newLatexTagsStr, setNewLatexTagsStr] = useState('');
  const [bundle, setBundle] = useState<ProjectBundle | null>(null);
  const [matrix, setMatrix] = useState<ComparisonMatrix | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [rqFilter, setRqFilter] = useState<string>('');
  const [datasetFilter, setDatasetFilter] = useState<string>('all');
  const [showSettings, setShowSettings] = useState(false);
  const [showNewProject, setShowNewProject] = useState(false);
  useEscapeDismiss(showNewProject, () => setShowNewProject(false));
  const [newProjForm, setNewProjForm] = useState({
    categoryId: '',
    title: '',
    venue: '',
    objective: '',
    overleafUrl: '',
  });
  const [collapsedCats, setCollapsedCats] = useState<Record<string, boolean>>({});
  const [creatingCat, setCreatingCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [renamingCatId, setRenamingCatId] = useState<string | null>(null);
  const [renameCatName, setRenameCatName] = useState('');
  const [draggingSlug, setDraggingSlug] = useState<string | null>(null);
  const [dragOverCatId, setDragOverCatId] = useState<string | null>(null);
  const [toast, setToast] = useState<string>('');

  const categories = config.categories || [];

  const toastTimerRef = React.useRef<number | null>(null);
  const notify = React.useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 2200);
  }, []);

  const libraryRequest = React.useRef(0);
  const refreshLibrary = React.useCallback(async () => {
    const request = ++libraryRequest.current;
    try {
      const idx = (await GetLibraryIndex()) as unknown as LibraryIndex;
      if (request !== libraryRequest.current) return;
      setLibraryIndex({
        folders: idx?.folders || [],
        papers: idx?.papers || [],
      });
    } catch {
      if (request !== libraryRequest.current) return;
      setLibraryIndex({ folders: [], papers: [] });
    }
  }, []);

  const handleSyncAllZotero = async () => {
    if (syncingZoteroAll) return;
    setSyncingZoteroAll(true);
    notify('Syncing Zotero collections & papers...');
    try {
      const rep = (await SyncAllFromZotero()) as any;
      await refreshLibrary();
      notify(
        `Synced ${rep.collectionsSynced} collections · +${rep.papersAdded} papers · ${rep.pdfsAttached} PDFs`
      );
    } catch (err: any) {
      notify(`Zotero sync failed: ${err}`);
    } finally {
      setSyncingZoteroAll(false);
    }
  };

  const openNewLatexModal = (presetProjectSlug?: string, presetTitle?: string) => {
    setNewLatexTitle(presetTitle || '');
    setNewLatexTemplate('conference');
    setNewLatexProjectSlug(presetProjectSlug || '');
    setNewLatexTagsStr('');
    setShowNewLatex(true);
  };

  const openLatexDoc = (docId: string) => {
    setSelectedLatexDocId(docId);
    setWorkspaceMode('latex');
  };

  const latexRequest = React.useRef(0);
  const refreshLatex = async (preferredDocId?: string) => {
    const request = ++latexRequest.current;
    try {
      const [docs, eng] = await Promise.all([ListLatexDocs(), GetLatexEngine()]);
      if (request !== latexRequest.current) return;
      const list = (docs as unknown as LatexDoc[]) || [];
      setLatexDocs(list);
      setLatexEngine(eng || '');
      if (preferredDocId !== undefined) {
        setSelectedLatexDocId(list.some((d) => d.id === preferredDocId) ? preferredDocId : '');
      } else if (selectedLatexDocId && !list.some((d) => d.id === selectedLatexDocId)) {
        setSelectedLatexDocId('');
      }
    } catch {
      if (request === latexRequest.current) setLatexDocs([]);
    }
  };

  const handleCreateLatexDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLatexTitle.trim()) return;
    const tags = newLatexTagsStr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const created = (await CreateLatexDoc(
      newLatexTitle.trim(),
      newLatexTemplate,
      newLatexProjectSlug,
      tags
    )) as unknown as LatexDoc;
    setShowNewLatex(false);
    setShowLatexMenu(false);
    setNewLatexTitle('');
    setNewLatexTagsStr('');
    await refreshLatex(created.id);
    setWorkspaceMode('latex');
    notify('LaTeX document created');
  };

  const handleDeleteLatexDoc = async (doc: LatexDoc, e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await confirm({
      title: `Delete "${doc.title}"?`,
      message: 'This deletes the LaTeX document and all .tex/.bib/figure files inside it.',
    });
    if (!ok) return;
    await DeleteLatexDoc(doc.id);
    await refreshLatex();
    notify('Document deleted');
  };

  const handleOpenPaperTab = React.useCallback((paperId: string) => {
    setOpenLibTabIds((prev) => (prev.includes(paperId) ? prev : [...prev, paperId]));
    setActiveLibTab(paperId);
  }, []);

  const handleClosePaperTab = React.useCallback((paperId?: string) => {
    if (!paperId) return;
    setOpenLibTabIds((prev) => {
      const idx = prev.indexOf(paperId);
      const next = prev.filter((id) => id !== paperId);
      setActiveLibTab((cur) => (cur === paperId ? next[Math.max(0, idx - 1)] || '__library__' : cur));
      return next;
    });
  }, []);

  const { childrenByParent, folderCounts, pdfCount } = React.useMemo(() => {
    const childrenByParent = new Map<string, LibraryFolder[]>();
    for (const folder of libraryIndex.folders) {
      const parent = folder.parentId || '';
      const children = childrenByParent.get(parent) || [];
      children.push(folder);
      childrenByParent.set(parent, children);
    }
    for (const children of childrenByParent.values()) {
      children.sort((a, b) => a.name.localeCompare(b.name));
    }

    let pdfCount = 0;
    const folderCounts = new Map<string, number>();
    for (const paper of libraryIndex.papers) {
      if (paper.pdfFile) pdfCount++;
      if (paper.folderId) {
        folderCounts.set(paper.folderId, (folderCounts.get(paper.folderId) || 0) + 1);
      }
    }
    const countPapers = (id: string): number => {
      let count = folderCounts.get(id) || 0;
      for (const child of childrenByParent.get(id) || []) count += countPapers(child.id);
      folderCounts.set(id, count);
      return count;
    };
    countPapers('');
    return { childrenByParent, folderCounts, pdfCount };
  }, [libraryIndex]);

  const handleCreateLibFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLibFolderName.trim()) return;
    const parentId = creatingSubFolderParentId || '';
    const fld: LibraryFolder = {
      id: `fld-${Date.now()}`,
      name: newLibFolderName.trim(),
      parentId: parentId || undefined,
    };
    await SaveLibraryFolders([...libraryIndex.folders, fld] as any);
    if (parentId) {
      setCollapsedLibFolders((prev) => ({ ...prev, [parentId]: false }));
    }
    setNewLibFolderName('');
    setCreatingSubFolderParentId(null);
    setSelectedLibFolder(fld.id);
    setActiveLibTab('__library__');
    await refreshLibrary();
    notify('Folder created');
  };

  const handleDeleteLibFolder = async (fld: LibraryFolder, e: React.MouseEvent) => {
    e.stopPropagation();
    const toRemove = new Set([fld.id]);
    for (const id of toRemove) {
      for (const child of childrenByParent.get(id) || []) toRemove.add(child.id);
    }
    const ok = await confirm({
      title: `Delete folder "${fld.name}"?`,
      message:
        toRemove.size > 1
          ? `This folder and ${toRemove.size - 1} sub-folder(s) will be removed. Papers inside will remain in My Library.`
          : 'Papers inside will remain in My Library.',
    });
    if (!ok) return;
    await SaveLibraryFolders(libraryIndex.folders.filter((x) => !toRemove.has(x.id)) as any);
    if (toRemove.has(selectedLibFolder)) setSelectedLibFolder('__all__');
    await refreshLibrary();
    notify('Folder deleted');
  };

  const libraryTags = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of libraryIndex.papers) {
      for (const t of p.tags || []) {
        const clean = t.trim();
        if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [libraryIndex.papers]);

  const allLibraryTags = React.useMemo(() => {
    const q = tagFilterQuery.trim().toLowerCase();
    return q ? libraryTags.filter(([tag]) => tag.toLowerCase().includes(q)) : libraryTags;
  }, [libraryTags, tagFilterQuery]);

  const renderLibraryFolderTree = (parentId: string, depth: number): React.ReactNode => {
    const children = childrenByParent.get(parentId) || [];

    return (
      <>
        {children.map((fld) => {
          const active = selectedLibFolder === fld.id && activeLibTab === '__library__';
          const hasChildren = childrenByParent.has(fld.id);
          const collapsed = !!collapsedLibFolders[fld.id];
          const cnt = folderCounts.get(fld.id) || 0;

          return (
            <div key={fld.id}>
              <div
                onClick={() => {
                  setSelectedLibFolder(fld.id);
                  setActiveLibTab('__library__');
                }}
                style={{ paddingLeft: `${8 + depth * 14}px` }}
                className={`group flex items-center justify-between pr-1.5 py-1 rounded-md text-[12px] cursor-pointer transition ${
                  active
                    ? 'bg-blue-600/12 text-blue-700 font-medium'
                    : 'text-zinc-700 hover:bg-zinc-200/50'
                }`}
              >
                <div className="flex items-center gap-1 min-w-0 flex-1">
                  {hasChildren ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCollapsedLibFolders((prev) => ({ ...prev, [fld.id]: !prev[fld.id] }));
                      }}
                      className="p-0.5 -ml-1 text-zinc-400 hover:text-zinc-700 cursor-pointer shrink-0"
                    >
                      {collapsed ? (
                        <ChevronRight className="w-3 h-3" />
                      ) : (
                        <ChevronDown className="w-3 h-3" />
                      )}
                    </button>
                  ) : (
                    <span className="w-3 shrink-0" />
                  )}
                  <Folder
                    className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-blue-600' : 'text-zinc-500'}`}
                  />
                  <span className="truncate">{fld.name}</span>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setCreatingSubFolderParentId(fld.id);
                      setNewLibFolderName('');
                      setCollapsedLibFolders((prev) => ({ ...prev, [fld.id]: false }));
                    }}
                    className="opacity-0 group-hover:opacity-100 p-0.5 text-zinc-400 hover:text-blue-600 cursor-pointer"
                    title={`New sub-folder in ${fld.name}`}
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteLibFolder(fld, e)}
                    className="opacity-0 group-hover:opacity-100 p-0.5 text-zinc-400 hover:text-red-600 cursor-pointer"
                    title="Delete folder"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                  <span
                    className={`text-[10.5px] tabular-nums ml-0.5 ${
                      active ? 'text-blue-600/80' : 'text-zinc-400'
                    }`}
                  >
                    {cnt}
                  </span>
                </div>
              </div>

              {creatingSubFolderParentId === fld.id && (
                <form
                  onSubmit={handleCreateLibFolder}
                  style={{ paddingLeft: `${22 + depth * 14}px` }}
                  className="pr-1.5 py-1"
                >
                  <div className="flex items-center gap-1 bg-white border border-blue-500 rounded-md px-1.5 py-0.5 shadow-2xs">
                    <Folder className="w-3 h-3 text-zinc-400 shrink-0" />
                    <input
                      value={newLibFolderName}
                      onChange={(e) => setNewLibFolderName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setCreatingSubFolderParentId(null);
                          setNewLibFolderName('');
                        }
                      }}
                      placeholder="Sub-folder..."
                      className="flex-1 min-w-0 text-[11.5px] bg-transparent focus:outline-none text-zinc-900"
                      autoFocus
                    />
                    <button type="submit" className="p-0.5 text-blue-600 hover:text-blue-800 cursor-pointer">
                      <Check className="w-3 h-3" />
                    </button>
                  </div>
                </form>
              )}

              {hasChildren && !collapsed && renderLibraryFolderTree(fld.id, depth + 1)}
            </div>
          );
        })}
      </>
    );
  };

  const refreshId = React.useRef(0);
  const projectsRequest = React.useRef(0);
  const bundleRequest = React.useRef(0);

  const refreshAll = async () => {
    const request = ++refreshId.current;
    // A slow Zotero connection or library scan must not block the project view.
    void GetZoteroStatus().then((status) => {
      if (request === refreshId.current) setZoteroStatus(status as unknown as ZoteroStatus);
    }).catch(() => {
      if (request === refreshId.current) setZoteroStatus(null);
    });
    void refreshLibrary();
    void refreshLatex();
    const configRequest = GetConfig().then((cfg) => {
      if (request !== refreshId.current) return;
      const parsedCfg = cfg as unknown as AppConfig;
      setConfig({ ...parsedCfg, categories: parsedCfg?.categories || [] });
    });
    await Promise.all([configRequest, refreshProjects()]);
  };

  const refreshProjects = async (preferredSlug?: string) => {
    const request = ++projectsRequest.current;
    const selection = bundleRequest.current;
    const list = await ListProjects();
    if (request !== projectsRequest.current) return;
    const projList = (list as unknown as Project[]) || [];
    setProjects(projList);
    if (selection !== bundleRequest.current) return;

    const target = preferredSlug || selectedSlug || projList[0]?.slug || '';
    if (target && projList.some((p) => p.slug === target)) {
      setSelectedSlug(target);
      await loadBundle(target);
    } else if (projList.length > 0) {
      setSelectedSlug(projList[0].slug);
      await loadBundle(projList[0].slug);
    } else {
      bundleRequest.current++;
      setSelectedSlug('');
      setBundle(null);
      setMatrix(null);
    }
  };

  const loadBundle = async (slug: string) => {
    const request = ++bundleRequest.current;
    const b = (await LoadProjectBundle(slug)) as unknown as ProjectBundle;
    if (request !== bundleRequest.current) return;
    setBundle({
      project: {
        ...b.project,
        links: b.project?.links || { overleafUrl: '', zoteroCollection: '', repoUrl: '', dataUrl: '' },
        datasets: b.project?.datasets || [],
        metrics: b.project?.metrics || [],
        quickNotes: b.project?.quickNotes || [],
        deadlines: b.project?.deadlines || [],
      },
      rqs: b.rqs || [],
      literature: b.literature || [],
      baselines: b.baselines || [],
      experiments: b.experiments || [],
      drafts: b.drafts || [],
    });
    const m = b.matrix;
    setMatrix({
      datasets: m?.datasets || [],
      metrics: m?.metrics || [],
      rows: m?.rows || [],
    });
  };

  useEffect(() => {
    refreshAll();
  }, []);

  // Keyboard shortcuts: Cmd+1..6 for tabs, Cmd+Plus/Minus/0 for UI zoom
  useEffect(() => {
    const savedScale = localStorage.getItem('rh-ui-scale');
    if (savedScale) {
      document.documentElement.style.fontSize = `${savedScale}px`;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        if (!e.shiftKey) {
          const idx = parseInt(e.key, 10) - 1;
          if (idx >= 0 && idx < TAB_ORDER.length) {
            e.preventDefault();
            setActiveTab(TAB_ORDER[idx]);
            return;
          }
        }
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          const cur = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
          const next = Math.min(24, Math.round((cur + 1) * 10) / 10);
          document.documentElement.style.fontSize = `${next}px`;
          localStorage.setItem('rh-ui-scale', String(next));
          notify(`Zoom ${Math.round((next / 16) * 100)}%`);
        } else if (e.key === '-') {
          e.preventDefault();
          const cur = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
          const next = Math.max(13, Math.round((cur - 1) * 10) / 10);
          document.documentElement.style.fontSize = `${next}px`;
          localStorage.setItem('rh-ui-scale', String(next));
          notify(`Zoom ${Math.round((next / 16) * 100)}%`);
        } else if (e.key === '0') {
          e.preventDefault();
          document.documentElement.style.fontSize = '';
          localStorage.removeItem('rh-ui-scale');
          notify('Zoom Auto');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const selectProject = async (slug: string) => {
    setWorkspaceMode('project');
    setSelectedSlug(slug);
    setRqFilter('');
    setDatasetFilter('all');
    await loadBundle(slug);
  };

  const openNewProject = (presetCategoryId?: string) => {
    setNewProjForm({
      categoryId: presetCategoryId !== undefined ? presetCategoryId : categories[0]?.id || '',
      title: '',
      venue: '',
      objective: '',
      overleafUrl: '',
    });
    setShowNewProject(true);
  };

  const saveCategories = async (nextCategories: Category[]) => {
    const nextCfg: AppConfig = { ...config, categories: nextCategories };
    await SaveConfig(nextCfg as any);
    setConfig(nextCfg);
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCatName.trim();
    if (!name) return;
    const cat: Category = {
      id: `cat-${Date.now()}`,
      name,
    };
    await saveCategories([...categories, cat]);
    setNewCatName('');
    setCreatingCat(false);
    notify('Category created');
  };

  const handleCommitRenameCategory = async (catId: string) => {
    const name = renameCatName.trim();
    setRenamingCatId(null);
    if (!name) return;
    const next = categories.map((c) => (c.id === catId ? { ...c, name } : c));
    await saveCategories(next);
    notify('Category renamed');
  };

  const handleDeleteCategory = async (cat: Category, e: React.MouseEvent) => {
    e.stopPropagation();
    const count = projects.filter((p) => p.categoryId === cat.id).length;
    const ok = await confirm({
      title: `Delete category "${cat.name}"?`,
      message:
        count > 0
          ? `${count} project(s) inside will be moved to Uncategorized (no project files will be deleted).`
          : 'This removes the empty category from the sidebar.',
    });
    if (!ok) return;
    const affected = projects.filter((p) => p.categoryId === cat.id);
    await Promise.all(affected.map((p) => SaveProject({ ...p, categoryId: '' } as any)));
    await saveCategories(categories.filter((c) => c.id !== cat.id));
    await refreshProjects();
    notify('Category deleted');
  };

  const handleMoveProjectToCategory = async (slug: string, categoryId: string) => {
    const proj = projects.find((p) => p.slug === slug);
    if (!proj || (proj.categoryId || '') === categoryId) return;
    await SaveProject({ ...proj, categoryId } as any);
    if (categoryId) {
      setCollapsedCats((prev) => ({ ...prev, [categoryId]: false }));
    }
    await refreshProjects(selectedSlug);
    notify('Project moved');
  };

  const toggleCat = (id: string) => {
    setCollapsedCats((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjForm.title.trim()) return;
    const created = await CreateProject({
      slug: '',
      categoryId: newProjForm.categoryId || '',
      title: newProjForm.title.trim(),
      objective: newProjForm.objective.trim(),
      venue: newProjForm.venue.trim(),
      deadline: '',
      status: 'active',
      links: {
        overleafUrl: newProjForm.overleafUrl.trim(),
        zoteroCollection: '',
        repoUrl: '',
        dataUrl: '',
      },
      datasets: [],
      metrics: [],
      createdAt: '',
      updatedAt: '',
    } as any);
    if (newProjForm.categoryId) {
      setCollapsedCats((prev) => ({ ...prev, [newProjForm.categoryId]: false }));
    }
    setShowNewProject(false);
    setNewProjForm({ categoryId: '', title: '', venue: '', objective: '', overleafUrl: '' });
    setWorkspaceMode('project');
    setActiveTab('overview');
    await refreshProjects((created as unknown as Project).slug);
    notify('Project created');
  };

  const handleCreateSampleProject = async () => {
    const created = await SeedSampleProject();
    setShowNewProject(false);
    setWorkspaceMode('project');
    setActiveTab('overview');
    await refreshProjects((created as unknown as Project).slug);
    notify('Sample project created');
  };

  const handleDeleteProject = async (slug: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const p = projects.find((x) => x.slug === slug);
    const ok = await confirm({
      title: `Delete project "${p?.title || slug}"?`,
      message: 'This permanently deletes the project folder (YAML & Markdown files) from disk.',
    });
    if (!ok) return;
    await DeleteProject(slug);
    await refreshProjects();
    notify('Project deleted');
  };

  const handleSaveProject = async (p: Project) => {
    await SaveProject(p as any);
    await refreshProjects(p.slug);
    notify('Saved');
  };

  const handleSaveRQs = async (rqs: ResearchQuestion[]) => {
    if (!selectedSlug) return;
    await SaveRQs(selectedSlug, rqs as any);
    await loadBundle(selectedSlug);
  };

  const handleSaveLiterature = async (items: LiteratureItem[]) => {
    if (!selectedSlug) return;
    await SaveLiterature(selectedSlug, items as any);
    await loadBundle(selectedSlug);
  };

  const handleSaveBaselines = async (baselines: Baseline[]) => {
    if (!selectedSlug) return;
    await SaveBaselines(selectedSlug, baselines as any);
    await loadBundle(selectedSlug);
  };

  const handleSaveExperiment = async (exp: Experiment) => {
    if (!selectedSlug) return;
    await SaveExperiment(selectedSlug, exp as any);
    await loadBundle(selectedSlug);
  };

  const handleDeleteExperiment = async (expId: string) => {
    if (!selectedSlug) return;
    await DeleteExperiment(selectedSlug, expId);
    await loadBundle(selectedSlug);
  };

  const handleSaveDrafts = async (drafts: Draft[]) => {
    if (!selectedSlug) return;
    await SaveDrafts(selectedSlug, drafts as any);
    await loadBundle(selectedSlug);
  };

  const handleSaveConfig = async (cfg: AppConfig) => {
    await SaveConfig(cfg as any);
    await refreshAll();
    notify('Settings saved');
  };

  const handleOpenExternal = (url: string) => {
    OpenExternal(url).catch((err) => notify(`Cannot open: ${err}`));
  };

  const handleJumpToRQ = (rqId: string, tab: ActiveTab) => {
    setRqFilter(rqId);
    setActiveTab(tab);
  };

  const handleJumpToDataset = (dsId: string) => {
    setDatasetFilter(dsId);
    setActiveTab('experiments');
  };

  const tabs: { id: ActiveTab; label: string; icon: LucideIcon; count?: number }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, count: bundle?.rqs.length },
    { id: 'literature', label: 'Literature', icon: BookOpenText, count: bundle?.literature.length },
    { id: 'datasets', label: 'Datasets', icon: Database, count: bundle?.project.datasets.length },
    { id: 'experiments', label: 'Experiments', icon: FlaskConical, count: bundle?.experiments.length },
    { id: 'matrix', label: 'Results Matrix', icon: Table2, count: matrix?.rows.length },
    { id: 'drafts', label: 'Drafts', icon: FilePenLine, count: bundle?.drafts.length },
  ];

  const knownCategoryIds = new Set(categories.map((c) => c.id));
  const uncategorizedProjects = projects.filter(
    (p) => !p.categoryId || !knownCategoryIds.has(p.categoryId)
  );

  const renderProjectRow = (p: Project) => {
    const active = workspaceMode === 'project' && p.slug === selectedSlug;
    return (
      <div
        key={p.slug}
        draggable
        onDragStart={(e) => {
          setDraggingSlug(p.slug);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', p.slug);
        }}
        onDragEnd={() => {
          setDraggingSlug(null);
          setDragOverCatId(null);
        }}
        onClick={() => selectProject(p.slug)}
        className={`group flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md cursor-pointer transition ${
          active
            ? 'bg-zinc-200/85 text-zinc-950'
            : 'text-zinc-700 hover:bg-zinc-200/45'
        } ${draggingSlug === p.slug ? 'opacity-50' : ''}`}
      >
        <div className="min-w-0 flex-1">
          <div className={`text-[12.5px] leading-snug truncate ${active ? 'font-medium' : 'font-normal'}`}>
            {p.title}
          </div>
          {p.venue && (
            <div className="text-[10.5px] text-zinc-500 truncate">{p.venue}</div>
          )}
        </div>
        <button
          onClick={(e) => handleDeleteProject(p.slug, e)}
          className="opacity-0 group-hover:opacity-100 p-1 text-zinc-400 hover:text-red-600 rounded transition cursor-pointer shrink-0"
          title="Delete project"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    );
  };

  const readingPDFTab = workspaceMode === 'library' && activeLibTab !== '__library__';
  const activeLatexDoc = selectedLatexDocId
    ? latexDocs.find((d) => d.id === selectedLatexDocId) || null
    : null;
  const currentProjectLatexDocs = bundle
    ? latexDocs.filter((d) => d.projectSlug === bundle.project.slug)
    : [];
  const titlebarPadding = isMacOS ? 'pl-[88px]' : 'pl-3';

  return (
    <div className="h-screen w-screen flex flex-col bg-white text-zinc-900 select-none">
      {/* Workspace title and tabs */}
      <header
        onDoubleClick={(e) => {
          const target = e.target as HTMLElement;
          if (target.closest('button, input, select, [data-tab-item]')) return;
          WindowToggleMaximise();
        }}
        className={`h-11 mac-drag border-b border-zinc-200 flex items-center justify-between gap-2 shrink-0 ${
          workspaceMode === 'library'
            ? `${titlebarPadding} pr-3 pt-1.5 bg-[#f2f2f3]`
            : 'pr-5 bg-white'
        }`}
      >
        {workspaceMode === 'latex' ? (
          activeLatexDoc ? (
            <div className={`flex-1 flex items-center justify-between h-full min-w-0 gap-2 ${titlebarPadding}`}>
              <button
                type="button"
                onClick={() => setSelectedLatexDocId('')}
                className="mac-no-drag h-7 px-2 rounded-md text-xs font-medium text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                All documents
              </button>

              <div className="mac-no-drag relative min-w-0">
                <button
                  type="button"
                  onClick={() => setShowLatexMenu((v) => !v)}
                  className="h-7 px-3 rounded-md text-[12.5px] font-semibold text-zinc-900 hover:bg-zinc-100 inline-flex items-center gap-1.5 max-w-md cursor-pointer transition"
                >
                  <span className="truncate">{activeLatexDoc.title}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                </button>

                {showLatexMenu && (
                  <div className="absolute left-1/2 -translate-x-1/2 top-full mt-1.5 w-80 bg-white rounded-lg shadow-xl border border-zinc-200 z-50 overflow-hidden">
                    <div className="px-3 py-2 border-b border-zinc-100 flex items-center justify-between bg-zinc-50/70">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                        Switch Document ({latexDocs.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowLatexMenu(false);
                          openNewLatexModal(activeLatexDoc.projectSlug);
                        }}
                        className="text-[11px] font-medium text-emerald-600 hover:text-emerald-700 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        New
                      </button>
                    </div>
                    <div className="max-h-64 overflow-y-auto divide-y divide-zinc-100">
                      {latexDocs.map((d) => {
                        const active = activeLatexDoc.id === d.id;
                        return (
                          <div
                            key={d.id}
                            onClick={() => {
                              setSelectedLatexDocId(d.id);
                              setShowLatexMenu(false);
                            }}
                            className={`group px-3 py-2 flex items-center justify-between gap-2 cursor-pointer transition ${
                              active ? 'bg-emerald-50/70 text-emerald-900 font-medium' : 'hover:bg-zinc-50 text-zinc-800'
                            }`}
                          >
                            <span className="text-xs truncate">{d.title}</span>
                            <button
                              type="button"
                              onClick={(e) => handleDeleteLatexDoc(d, e)}
                              className="opacity-0 group-hover:opacity-100 p-1 text-zinc-400 hover:text-red-600 cursor-pointer shrink-0"
                              title="Delete"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setHistoryTrigger((n) => n + 1)}
                className="mac-no-drag h-7 px-2.5 rounded-md text-xs font-medium text-zinc-700 hover:text-zinc-950 hover:bg-zinc-100 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                title="View Version History & Restore"
              >
                <History className="w-3.5 h-3.5 text-emerald-600" />
                History
              </button>
            </div>
          ) : (
            <div className="flex items-center h-full min-w-0">
              <div className={`w-[17rem] shrink-0 h-full pr-3 flex items-center border-r border-zinc-200/90 bg-[#f6f6f7] text-[12px] font-semibold text-zinc-500 tracking-tight truncate ${titlebarPadding}`}>
                LaTeX Studio
              </div>
              <div className="flex items-center gap-2 pl-5 text-xs text-zinc-500">
                <FileCode2 className="w-4 h-4 text-emerald-600" />
                <span className="font-semibold text-zinc-900">Documents</span>
                {latexEngine && (
                  <span className="text-[10.5px] font-mono px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-500 border border-zinc-200/80">
                    {latexEngine}
                  </span>
                )}
              </div>
            </div>
          )
        ) : workspaceMode === 'library' ? (
          <div className="flex items-end gap-1 h-full min-w-0 flex-1 overflow-x-auto overflow-y-hidden no-scrollbar">
            {/* Pinned My Library tab */}
            <button
              type="button"
              data-tab-item
              onClick={() => setActiveLibTab('__library__')}
              className={`mac-no-drag h-full px-3 rounded-t-md text-[12px] inline-flex items-center gap-1.5 shrink-0 transition cursor-pointer border-x border-t ${
                activeLibTab === '__library__'
                  ? 'bg-white border-zinc-200/90 text-zinc-950 font-semibold -mb-px pb-px'
                  : 'bg-transparent border-transparent text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900'
              }`}
            >
              <BookMarked className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>My Library</span>
            </button>

            {/* Open PDF Reader Tabs */}
            {openLibTabIds.map((pid) => {
              const paper = libraryIndex.papers.find((p) => p.id === pid);
              const active = activeLibTab === pid;
              const label = paper?.title || 'Paper';
              return (
                <div
                  key={pid}
                  data-tab-item
                  onClick={() => setActiveLibTab(pid)}
                  title={label}
                  className={`mac-no-drag group h-full max-w-[210px] pl-2.5 pr-1.5 rounded-t-md text-[11.5px] inline-flex items-center gap-1.5 shrink-0 transition cursor-pointer border-x border-t ${
                    active
                      ? 'bg-white border-zinc-200/90 text-zinc-950 font-medium -mb-px pb-px'
                      : 'bg-zinc-200/40 border-transparent text-zinc-600 hover:bg-zinc-200/80 hover:text-zinc-900'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-red-600 shrink-0" />
                  <span className="truncate">{label}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleClosePaperTab(pid);
                    }}
                    className="p-0.5 rounded text-zinc-400 hover:text-zinc-900 hover:bg-zinc-200/80 cursor-pointer shrink-0"
                    title="Close tab"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        ) : bundle ? (
          <div className="flex items-center h-full min-w-0">
            <div className={`w-[17rem] shrink-0 h-full pr-3 flex items-center gap-1.5 border-r border-zinc-200/90 bg-[#f6f6f7] text-[12px] font-semibold text-zinc-500 tracking-tight truncate ${titlebarPadding}`}>
              <img src="/shoko-icon.png" alt="" className="size-5 shrink-0" />
              Shoko
            </div>
            <nav aria-label="Project sections" className="mac-no-drag flex min-w-0 items-center gap-2 overflow-x-auto h-full px-2 min-[1100px]:gap-4 min-[1100px]:px-4 min-[1280px]:gap-6 min-[1280px]:px-6">
              {tabs.map((t, idx) => {
                const active = activeTab === t.id;
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    onClick={() => setActiveTab(t.id)}
                    title={`${shortcutModifier}${idx + 1}`}
                    className={`relative h-full shrink-0 text-[13px] transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap border-b-2 ${
                      active
                        ? 'border-blue-600 text-zinc-950 font-semibold'
                        : 'border-transparent text-zinc-500 hover:text-zinc-900 hover:border-zinc-300'
                    }`}
                  >
                    <Icon aria-hidden="true" className={`size-3.5 shrink-0 ${active ? 'text-blue-600' : ''}`} />
                    <span>{t.label}</span>
                    {t.count !== undefined && t.count > 0 && (
                      <span
                        className={`text-[11px] tabular-nums px-1.5 py-0.2 rounded-full ${
                          active
                            ? 'bg-blue-50 text-blue-700 font-medium'
                            : 'bg-zinc-100 text-zinc-500'
                        }`}
                      >
                        {t.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        ) : (
          <span className={`flex items-center gap-1.5 text-[13px] font-medium text-zinc-500 ${titlebarPadding}`}>
            <img src="/shoko-icon.png" alt="" className="size-5 shrink-0" />
            Shoko
          </span>
        )}

        <div className="mac-no-drag flex items-center gap-1.5 shrink-0">
          {updates.status?.availableVersion && (
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md cursor-pointer"
            >
              <RefreshCw aria-hidden="true" className="size-3" />
              {updates.status.ready ? 'Update Ready' : 'Update Available'}
            </button>
          )}
          {toast && (
            <span className="text-[11px] font-medium px-2.5 py-1 rounded-md bg-zinc-900 text-white mr-1">
              {toast}
            </span>
          )}
          {workspaceMode === 'project' && bundle && (
            <>
              <button
                onClick={() => {
                  if (currentProjectLatexDocs.length > 0) {
                    openLatexDoc(currentProjectLatexDocs[0].id);
                  } else {
                    openNewLatexModal(bundle.project.slug, bundle.project.title);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs transition cursor-pointer"
                title={
                  currentProjectLatexDocs.length > 0
                    ? `Open "${currentProjectLatexDocs[0].title}" in LaTeX Studio`
                    : 'Create a LaTeX manuscript for this project'
                }
              >
                <FileCode2 className="w-3.5 h-3.5" />
                LaTeX
                {currentProjectLatexDocs.length > 0 && (
                  <span className="text-[10.5px] bg-white/20 px-1 rounded">
                    {currentProjectLatexDocs.length}
                  </span>
                )}
              </button>
              {bundle.project.links.repoUrl && (
                <button
                  onClick={() => handleOpenExternal(bundle.project.links.repoUrl)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-zinc-700 hover:text-zinc-950 bg-zinc-100/80 hover:bg-zinc-200/70 transition cursor-pointer"
                  title="Open Code Repository"
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  Repo
                </button>
              )}
              <button
                onClick={() => OpenProjectFolder(bundle.project.slug)}
                className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition cursor-pointer"
                title="Open the Markdown and YAML folder"
              >
                <FolderOpen className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main Split Body */}
      <div className="flex-1 flex min-h-0">
        {/* Far-Left Vertical Icon Rail (Projects / Library / Settings) */}
        <nav
          aria-label="Workspace Switcher"
          className="w-12 shrink-0 bg-[#efefef] border-r border-zinc-200/90 flex flex-col items-center py-2.5 z-30"
        >
          {/* Top vertical mode icons */}
          <div className="flex flex-col items-center gap-1.5 w-full px-1.5">
            <div className="relative group flex items-center justify-center w-full">
              {workspaceMode === 'project' && (
                <span className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-blue-600" />
              )}
              <button
                type="button"
                onClick={() => setWorkspaceMode('project')}
                aria-label="Projects"
                className={`w-9 h-9 rounded-lg flex items-center justify-center transition cursor-pointer ${
                  workspaceMode === 'project'
                    ? 'bg-white text-blue-600 shadow-xs border border-zinc-200/90'
                    : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70'
                }`}
              >
                <Folder className="w-[18px] h-[18px]" />
              </button>
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-100 absolute left-full ml-2 top-1/2 -translate-y-1/2 z-50 whitespace-nowrap px-2 py-1 rounded-md bg-zinc-900 text-white text-[11px] font-medium shadow-md">
                Projects
              </span>
            </div>

            <div className="relative group flex items-center justify-center w-full">
              {workspaceMode === 'library' && (
                <span className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-blue-600" />
              )}
              <button
                type="button"
                onClick={() => {
                  if (workspaceMode === 'library') {
                    setActiveLibTab('__library__');
                  } else {
                    setWorkspaceMode('library');
                  }
                }}
                aria-label="Library"
                className={`w-9 h-9 rounded-lg flex items-center justify-center transition cursor-pointer ${
                  workspaceMode === 'library'
                    ? 'bg-white text-blue-600 shadow-xs border border-zinc-200/90'
                    : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70'
                }`}
              >
                <BookMarked className="w-[18px] h-[18px]" />
              </button>
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-100 absolute left-full ml-2 top-1/2 -translate-y-1/2 z-50 whitespace-nowrap px-2 py-1 rounded-md bg-zinc-900 text-white text-[11px] font-medium shadow-md">
                Library ({libraryIndex.papers.length})
              </span>
            </div>

            <div className="relative group flex items-center justify-center w-full">
              {workspaceMode === 'latex' && (
                <span className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-blue-600" />
              )}
              <button
                type="button"
                onClick={() => {
                  if (workspaceMode === 'latex') {
                    setSelectedLatexDocId('');
                  } else {
                    setWorkspaceMode('latex');
                  }
                }}
                aria-label="LaTeX"
                className={`w-9 h-9 rounded-lg flex items-center justify-center transition cursor-pointer ${
                  workspaceMode === 'latex'
                    ? 'bg-white text-blue-600 shadow-xs border border-zinc-200/90'
                    : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70'
                }`}
              >
                <FileCode2 className="w-[18px] h-[18px]" />
              </button>
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-100 absolute left-full ml-2 top-1/2 -translate-y-1/2 z-50 whitespace-nowrap px-2 py-1 rounded-md bg-zinc-900 text-white text-[11px] font-medium shadow-md">
                LaTeX ({latexDocs.length})
              </span>
            </div>
          </div>

          {/* Bottom Settings Icon with Zotero status indicator */}
          <div className="mt-auto flex flex-col items-center gap-1.5 w-full px-1.5">
            <div className="relative group flex items-center justify-center w-full">
              <button
                type="button"
                onClick={() => setShowSettings(true)}
                aria-label="Settings"
                className="relative w-9 h-9 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 transition cursor-pointer"
              >
                <Settings className="w-[18px] h-[18px]" />
                <span
                  className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full border border-[#efefef] ${
                    zoteroStatus?.connected ? 'bg-emerald-500' : 'bg-zinc-400'
                  }`}
                />
              </button>
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-100 absolute left-full ml-2 top-1/2 -translate-y-1/2 z-50 whitespace-nowrap px-2 py-1 rounded-md bg-zinc-900 text-white text-[11px] font-medium shadow-md">
                Settings · {zoteroStatus?.connected ? `Zotero (${zoteroStatus.itemCount})` : 'Zotero offline'}
              </span>
            </div>
          </div>
        </nav>

        {/* Secondary Context Sidebar — hidden on PDF tabs & LaTeX mode (LaTeX owns its Overleaf 3-pane layout) */}
        {!readingPDFTab && workspaceMode !== 'latex' && (
          <aside className="w-56 shrink-0 bg-[#f6f6f7] border-r border-zinc-200/90 flex flex-col min-h-0 pt-2">
        {workspaceMode === 'library' ? (
          /* Library Sidebar Mode — Zotero 7 Tree + Bottom Tag Cloud */
          <div className="flex-1 flex flex-col min-h-0">
            {/* Upper scrollable folder tree */}
            <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-0.5">
              <button
                onClick={() => {
                  setSelectedLibFolder('__all__');
                  setActiveLibTab('__library__');
                }}
                className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md text-[12px] transition cursor-pointer ${
                  selectedLibFolder === '__all__' && activeLibTab === '__library__'
                    ? 'bg-blue-600/12 text-blue-700 font-semibold'
                    : 'text-zinc-800 font-medium hover:bg-zinc-200/50'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <BookMarked
                    className={`w-3.5 h-3.5 shrink-0 ${
                      selectedLibFolder === '__all__' && activeLibTab === '__library__'
                        ? 'text-blue-600'
                        : 'text-zinc-600'
                    }`}
                  />
                  <span className="truncate">My Library</span>
                </span>
                <span className="text-[10.5px] font-mono text-zinc-500 tabular-nums">
                  {libraryIndex.papers.length}
                </span>
              </button>

              <button
                onClick={() => {
                  setSelectedLibFolder('__pdf__');
                  setActiveLibTab('__library__');
                }}
                className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md text-[12px] transition cursor-pointer ${
                  selectedLibFolder === '__pdf__' && activeLibTab === '__library__'
                    ? 'bg-blue-600/12 text-blue-700 font-medium'
                    : 'text-zinc-700 hover:bg-zinc-200/50'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <FileText
                    className={`w-3.5 h-3.5 shrink-0 ${
                      selectedLibFolder === '__pdf__' && activeLibTab === '__library__'
                        ? 'text-blue-600'
                        : 'text-zinc-500'
                    }`}
                  />
                  <span className="truncate">With Local PDF</span>
                </span>
                <span className="text-[10.5px] font-mono text-zinc-500 tabular-nums">
                  {pdfCount}
                </span>
              </button>

              <div className="pt-2 mt-1.5 border-t border-zinc-200/80 space-y-0.5">
                <div className="flex items-center justify-between px-1.5 pb-1">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
                    Collections
                  </span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={syncingZoteroAll}
                      onClick={handleSyncAllZotero}
                      className="p-0.5 rounded text-zinc-500 hover:text-blue-600 hover:bg-zinc-200/70 transition cursor-pointer disabled:opacity-50"
                      title="Sync all Zotero collections, papers & PDFs"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncingZoteroAll ? 'animate-spin text-blue-600' : ''}`} />
                    </button>
                    <button
                      onClick={() => {
                        setCreatingSubFolderParentId('');
                        setNewLibFolderName('');
                      }}
                      className="p-0.5 rounded text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 transition cursor-pointer"
                      title="New Collection Folder"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {creatingSubFolderParentId === '' && (
                  <form onSubmit={handleCreateLibFolder} className="px-1 pb-1">
                    <div className="flex items-center gap-1 bg-white border border-blue-500 rounded-md px-2 py-1 shadow-2xs">
                      <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <input
                        value={newLibFolderName}
                        onChange={(e) => setNewLibFolderName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setCreatingSubFolderParentId(null);
                            setNewLibFolderName('');
                          }
                        }}
                        placeholder="Collection name..."
                        className="flex-1 min-w-0 text-xs bg-transparent focus:outline-none text-zinc-900"
                        autoFocus
                      />
                      <button type="submit" className="p-0.5 text-blue-600 hover:text-blue-800 cursor-pointer">
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </form>
                )}

                {libraryIndex.folders.length === 0 && creatingSubFolderParentId === null ? (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      disabled={syncingZoteroAll}
                      onClick={handleSyncAllZotero}
                      className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11.5px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncingZoteroAll ? 'animate-spin' : ''}`} />
                      {syncingZoteroAll ? 'Syncing Zotero...' : 'Sync All from Zotero'}
                    </button>
                    <button
                      onClick={() => {
                        setCreatingSubFolderParentId('');
                        setNewLibFolderName('');
                      }}
                      className="w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11.5px] text-zinc-400 hover:text-zinc-700 hover:bg-zinc-200/50 border border-dashed border-zinc-300/80 transition cursor-pointer"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      New Collection
                    </button>
                  </div>
                ) : (
                  renderLibraryFolderTree('', 0)
                )}
              </div>
            </div>

            {/* Bottom Tag Cloud + Filter Tags (Zotero 7 style) */}
            <div className="border-t border-zinc-200/90 bg-[#f2f2f3] flex flex-col shrink-0">
              <div className="max-h-32 overflow-y-auto px-2 py-2 flex flex-wrap gap-1 content-start">
                {allLibraryTags.length === 0 ? (
                  <span className="text-[11px] text-zinc-400 px-1 py-0.5">
                    {tagFilterQuery ? 'No matching tags' : 'No tags yet'}
                  </span>
                ) : (
                  <>
                    {allLibraryTags.slice(0, 120).map(([tag, count]) => {
                      const active = selectedLibTag === tag;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => {
                            setSelectedLibTag(active ? '' : tag);
                            setActiveLibTab('__library__');
                          }}
                          title={`${tag} (${count})`}
                          className={`px-1.5 py-0.5 rounded text-[11px] leading-tight transition cursor-pointer truncate max-w-full ${
                            active
                              ? 'bg-blue-600 text-white font-medium'
                              : 'bg-zinc-200/80 text-zinc-700 hover:bg-zinc-300/80'
                          }`}
                        >
                          {tag}
                        </button>
                      );
                    })}
                    {allLibraryTags.length > 120 && (
                      <span className="text-[10px] text-zinc-400 px-1 py-0.5">
                        +{allLibraryTags.length - 120} more (filter to narrow)
                      </span>
                    )}
                  </>
                )}
              </div>
              <div className="px-2 pb-2 pt-0.5">
                <div className="relative flex items-center">
                  <Search className="w-3 h-3 text-zinc-400 absolute left-2 pointer-events-none" />
                  <input
                    value={tagFilterQuery}
                    onChange={(e) => setTagFilterQuery(e.target.value)}
                    placeholder="Filter Tags"
                    className="w-full h-6.5 pl-6 pr-6 text-[11px] bg-white border border-zinc-300/90 rounded focus:outline-none focus:border-blue-500 text-zinc-800 placeholder:text-zinc-400"
                  />
                  {(tagFilterQuery || selectedLibTag) && (
                    <button
                      type="button"
                      onClick={() => {
                        setTagFilterQuery('');
                        setSelectedLibTag('');
                      }}
                      className="absolute right-1.5 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                      title="Clear tag filter"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Projects Sidebar Mode */
          <>
        <div className="px-3.5 pb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Projects
          </span>
          <div className="flex items-center gap-0.5">
            <button
              onClick={() => {
                setCreatingCat(true);
                setNewCatName('');
              }}
              className="p-1 rounded text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 transition cursor-pointer"
              title="New Category"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => openNewProject()}
              className="p-1 rounded text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 transition cursor-pointer"
              title="New Project"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Inline New Category Input */}
        {creatingCat && (
          <form onSubmit={handleCreateCategory} className="px-2.5 pb-2">
            <div className="flex items-center gap-1 bg-white border border-blue-500 rounded-md px-2 py-1 shadow-2xs">
              <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <input
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setCreatingCat(false);
                    setNewCatName('');
                  }
                }}
                placeholder="Category name..."
                className="flex-1 min-w-0 text-xs bg-transparent focus:outline-none text-zinc-900"
                autoFocus
              />
              <button
                type="submit"
                className="p-0.5 text-blue-600 hover:text-blue-800 cursor-pointer"
                title="Create"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreatingCat(false);
                  setNewCatName('');
                }}
                className="p-0.5 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                title="Cancel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        )}

        <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-1.5">
          {/* Categories Tree */}
          {categories.map((cat) => {
            const catProjects = projects.filter((p) => p.categoryId === cat.id);
            const collapsed = !!collapsedCats[cat.id];
            const isRenaming = renamingCatId === cat.id;
            const isDropTarget = dragOverCatId === cat.id;

            return (
              <div
                key={cat.id}
                onDragOver={(e) => {
                  if (!draggingSlug) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setDragOverCatId(cat.id);
                }}
                onDragLeave={() => {
                  if (dragOverCatId === cat.id) setDragOverCatId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const slug = e.dataTransfer.getData('text/plain') || draggingSlug;
                  setDragOverCatId(null);
                  setDraggingSlug(null);
                  if (slug) handleMoveProjectToCategory(slug, cat.id);
                }}
                className={`rounded-md transition ${
                  isDropTarget ? 'bg-blue-50/80 ring-1 ring-blue-400' : ''
                }`}
              >
                {/* Category Header Row */}
                <div className="group flex items-center justify-between gap-1 px-1.5 py-1 rounded-md hover:bg-zinc-200/50 transition">
                  {isRenaming ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleCommitRenameCategory(cat.id);
                      }}
                      className="flex-1 flex items-center gap-1 min-w-0"
                    >
                      <input
                        value={renameCatName}
                        onChange={(e) => setRenameCatName(e.target.value)}
                        onBlur={() => handleCommitRenameCategory(cat.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setRenamingCatId(null);
                        }}
                        className="flex-1 min-w-0 text-xs font-medium bg-white border border-blue-500 rounded px-1.5 py-0.5 focus:outline-none"
                        autoFocus
                      />
                    </form>
                  ) : (
                    <button
                      onClick={() => toggleCat(cat.id)}
                      className="flex-1 flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
                    >
                      <span className="text-zinc-400 shrink-0">
                        {collapsed ? (
                          <ChevronRight className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <Folder className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                      <span className="text-[12px] font-semibold text-zinc-800 truncate">
                        {cat.name}
                      </span>
                      <span className="text-[10.5px] text-zinc-400 tabular-nums shrink-0">
                        {catProjects.length}
                      </span>
                    </button>
                  )}

                  {!isRenaming && (
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openNewProject(cat.id);
                        }}
                        className="p-0.5 rounded text-zinc-400 hover:text-blue-600 hover:bg-white/80 cursor-pointer"
                        title={`New project in ${cat.name}`}
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenamingCatId(cat.id);
                          setRenameCatName(cat.name);
                        }}
                        className="p-0.5 rounded text-zinc-400 hover:text-zinc-800 hover:bg-white/80 cursor-pointer"
                        title="Rename category"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => handleDeleteCategory(cat, e)}
                        className="p-0.5 rounded text-zinc-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        title="Delete category"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Nested Projects */}
                {!collapsed && (
                  <div className="ml-3 pl-2 border-l border-zinc-200/90 space-y-0.5 mt-0.5">
                    {catProjects.length === 0 ? (
                      <button
                        onClick={() => openNewProject(cat.id)}
                        className="w-full text-left px-2 py-1 text-[11.5px] text-zinc-400 hover:text-blue-600 rounded hover:bg-zinc-200/40 transition cursor-pointer"
                      >
                        + New project
                      </button>
                    ) : (
                      catProjects.map(renderProjectRow)
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* Uncategorized Projects */}
          {categories.length === 0 ? (
            <div className="space-y-0.5">
              {projects.map(renderProjectRow)}
              {!creatingCat && (
                <button
                  onClick={() => {
                    setCreatingCat(true);
                    setNewCatName('');
                  }}
                  className="mt-2 w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11.5px] text-zinc-400 hover:text-zinc-700 hover:bg-zinc-200/50 border border-dashed border-zinc-300/80 transition cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  New Category
                </button>
              )}
            </div>
          ) : (
            (uncategorizedProjects.length > 0 || draggingSlug) && (
              <div
                onDragOver={(e) => {
                  if (!draggingSlug) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setDragOverCatId('__uncat__');
                }}
                onDragLeave={() => {
                  if (dragOverCatId === '__uncat__') setDragOverCatId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const slug = e.dataTransfer.getData('text/plain') || draggingSlug;
                  setDragOverCatId(null);
                  setDraggingSlug(null);
                  if (slug) handleMoveProjectToCategory(slug, '');
                }}
                className={`rounded-md pt-1 transition ${
                  dragOverCatId === '__uncat__' ? 'bg-blue-50/80 ring-1 ring-blue-400' : ''
                }`}
              >
                <div className="group flex items-center justify-between gap-1 px-1.5 py-1 rounded-md hover:bg-zinc-200/50 transition">
                  <button
                    onClick={() => toggleCat('__uncat__')}
                    className="flex-1 flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
                  >
                    <span className="text-zinc-400 shrink-0">
                      {collapsedCats['__uncat__'] ? (
                        <ChevronRight className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </span>
                    <span className="text-[11.5px] font-medium text-zinc-500 truncate">
                      Uncategorized
                    </span>
                    <span className="text-[10.5px] text-zinc-400 tabular-nums shrink-0">
                      {uncategorizedProjects.length}
                    </span>
                  </button>
                  <button
                    onClick={() => openNewProject('')}
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-zinc-400 hover:text-blue-600 hover:bg-white/80 cursor-pointer"
                    title="New uncategorized project"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>

                {!collapsedCats['__uncat__'] && uncategorizedProjects.length > 0 && (
                  <div className="ml-3 pl-2 border-l border-zinc-200/80 space-y-0.5 mt-0.5">
                    {uncategorizedProjects.map(renderProjectRow)}
                  </div>
                )}
              </div>
            )
          )}
        </div>
          </>
        )}
          </aside>
        )}

        {/* Main Document Canvas */}
        <main className="flex-1 flex flex-col min-w-0 bg-white">
        {/* Workspace Body */}
        {workspaceMode === 'latex' ? (
          <div className="flex-1 min-h-0 overflow-hidden">
            <React.Suspense fallback={<div className="h-full flex items-center justify-center text-xs text-zinc-400">Loading LaTeX Studio...</div>}>
              {activeLatexDoc ? (
                <LatexWorkspace
                  doc={activeLatexDoc}
                  libraryPapers={libraryIndex.papers}
                  engineName={latexEngine}
                  historyTrigger={historyTrigger}
                  onNotify={notify}
                />
              ) : (
                <LatexDashboard
                  docs={latexDocs}
                  projects={projects}
                  onOpenDoc={(id) => setSelectedLatexDocId(id)}
                  onNewDoc={(presetSlug) => openNewLatexModal(presetSlug)}
                  onReloadDocs={() => refreshLatex()}
                  onNotify={notify}
                />
              )}
            </React.Suspense>
          </div>
        ) : workspaceMode === 'library' ? (
          <div className="flex-1 min-h-0 overflow-hidden">
            <React.Suspense fallback={<div className="h-full flex items-center justify-center text-xs text-zinc-400">Loading Library...</div>}>
              <LibraryView
                index={libraryIndex}
                selectedFolder={selectedLibFolder}
                selectedTag={selectedLibTag}
                activeTabId={activeLibTab}
                openTabIds={openLibTabIds}
                zoteroStatus={zoteroStatus}
                onOpenPaperTab={handleOpenPaperTab}
                onClosePaperTab={handleClosePaperTab}
                onNotify={notify}
                onReloadLibrary={refreshLibrary}
              />
            </React.Suspense>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-8 py-6 select-text">
            {!bundle ? (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-3">
                <div className="text-sm text-zinc-500">No research project selected.</div>
                <button
                  onClick={() => openNewProject()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-zinc-900 text-white rounded-md hover:bg-zinc-800 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Project
                </button>
              </div>
            ) : (
              <div className="max-w-6xl mx-auto">
                {activeTab === 'overview' && (
                  <OverviewTab
                    bundle={bundle}
                    categories={categories}
                    onSaveProject={handleSaveProject}
                    onSaveRQs={handleSaveRQs}
                    onOpenExternal={handleOpenExternal}
                    onJumpToRQ={handleJumpToRQ}
                  />
                )}
                {activeTab === 'literature' && (
                  <LiteratureTab
                    bundle={bundle}
                    libraryPapers={libraryIndex.papers}
                    zoteroStatus={zoteroStatus}
                    rqFilter={rqFilter}
                    onClearRQFilter={() => setRqFilter('')}
                    onSaveLiterature={handleSaveLiterature}
                    onReloadBundle={async () => {
                      await loadBundle(bundle.project.slug);
                      await refreshLibrary();
                    }}
                    onOpenExternal={handleOpenExternal}
                    onOpenSettings={() => setShowSettings(true)}
                  />
                )}
                {activeTab === 'datasets' && (
                  <DatasetsTab
                    bundle={bundle}
                    onSaveProject={handleSaveProject}
                    onOpenExternal={handleOpenExternal}
                    onJumpToDataset={handleJumpToDataset}
                  />
                )}
                {activeTab === 'experiments' && (
                  <ExperimentsTab
                    bundle={bundle}
                    rqFilter={rqFilter}
                    datasetFilter={datasetFilter}
                    onDatasetFilterChange={setDatasetFilter}
                    onClearRQFilter={() => setRqFilter('')}
                    onSaveExperiment={handleSaveExperiment}
                    onDeleteExperiment={handleDeleteExperiment}
                  />
                )}
                {activeTab === 'matrix' && (
                  <MatrixTab
                    bundle={bundle}
                    matrix={matrix}
                    onSaveProject={handleSaveProject}
                    onSaveBaselines={handleSaveBaselines}
                  />
                )}
                {activeTab === 'drafts' && (
                  <DraftsTab
                    bundle={bundle}
                    rqFilter={rqFilter}
                    latexDocs={currentProjectLatexDocs}
                    onOpenLatexDoc={openLatexDoc}
                    onNewLatexDoc={() => openNewLatexModal(bundle.project.slug, bundle.project.title)}
                    onClearRQFilter={() => setRqFilter('')}
                    onSaveDrafts={handleSaveDrafts}
                    onOpenExternal={handleOpenExternal}
                  />
                )}
              </div>
            )}
          </div>
        )}
        </main>
      </div>

      {/* New Project Modal */}
      {showNewProject && (
        <div
          onMouseDown={backdropMouseDown(() => setShowNewProject(false))}
          className="fixed inset-0 bg-black/25 flex items-center justify-center z-50 p-4"
        >
          <form
            onSubmit={handleCreateProject}
            className="bg-white rounded-lg shadow-xl border border-zinc-200 w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">New Research Project</h3>
              <button
                type="button"
                onClick={() => setShowNewProject(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Category</label>
                <select
                  value={newProjForm.categoryId}
                  onChange={(e) => setNewProjForm({ ...newProjForm, categoryId: e.target.value })}
                  className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md bg-white focus:outline-none focus:border-blue-600"
                >
                  <option value="">Uncategorized</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Title</label>
                <input
                  value={newProjForm.title}
                  onChange={(e) => setNewProjForm({ ...newProjForm, title: e.target.value })}
                  placeholder="Paper or project title"
                  className="w-full px-2.5 py-1.5 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-zinc-900"
                  required
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Target Venue</label>
                <input
                  value={newProjForm.venue}
                  onChange={(e) => setNewProjForm({ ...newProjForm, venue: e.target.value })}
                  placeholder="e.g. ACL 2027, NeurIPS 2027"
                  className="w-full px-2.5 py-1.5 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-zinc-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Objective</label>
                <textarea
                  rows={2}
                  value={newProjForm.objective}
                  onChange={(e) => setNewProjForm({ ...newProjForm, objective: e.target.value })}
                  placeholder="Core research goal..."
                  className="w-full px-2.5 py-1.5 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-zinc-900"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-100">
              <button
                type="button"
                onClick={handleCreateSampleProject}
                className="text-xs font-medium text-blue-600 hover:text-blue-800 cursor-pointer"
              >
                + Create Sample Project
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewProject(false)}
                  className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md cursor-pointer"
                >
                  Create
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* New LaTeX Document Modal */}
      {showNewLatex && (
        <div
          onMouseDown={backdropMouseDown(() => setShowNewLatex(false))}
          className="fixed inset-0 bg-black/25 flex items-center justify-center z-50 p-4"
        >
          <form
            onSubmit={handleCreateLatexDoc}
            className="bg-white rounded-lg shadow-xl border border-zinc-200 w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">New LaTeX Paper</h3>
              <button
                type="button"
                onClick={() => setShowNewLatex(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Paper Title</label>
                <input
                  value={newLatexTitle}
                  onChange={(e) => setNewLatexTitle(e.target.value)}
                  placeholder="e.g. Temporal Knowledge Graph Reasoning"
                  className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  required
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Research Project</label>
                <select
                  value={newLatexProjectSlug}
                  onChange={(e) => setNewLatexProjectSlug(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md bg-white focus:outline-none focus:border-emerald-600"
                >
                  <option value="">Unassigned</option>
                  {projects.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Template</label>
                <select
                  value={newLatexTemplate}
                  onChange={(e) => setNewLatexTemplate(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md bg-white focus:outline-none focus:border-emerald-600"
                >
                  <option value="conference">Conference Paper (Two-Column, ACL/IEEE style)</option>
                  <option value="article">Journal Article / Preprint (Single-Column)</option>
                  <option value="blank">Blank Document</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Tags (optional, comma-separated)</label>
                <input
                  value={newLatexTagsStr}
                  onChange={(e) => setNewLatexTagsStr(e.target.value)}
                  placeholder="Conference, PhD, ACL"
                  className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-emerald-600"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => setShowNewLatex(false)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 rounded-md cursor-pointer"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {showSettings && (
        <React.Suspense fallback={null}>
          <SettingsModal
            updates={updates}
            config={config}
            zoteroStatus={zoteroStatus}
            onSaveConfig={handleSaveConfig}
            onReloadLibrary={refreshLibrary}
            onClose={() => setShowSettings(false)}
          />
        </React.Suspense>
      )}
    </div>
  );
}
