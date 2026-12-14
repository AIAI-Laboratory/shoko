import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  LibraryHighlight,
  LibraryIndex,
  ProjectOverview,
  QuickNote,
  SyncConfig,
  SyncReport,
} from '../types';
import { loadSyncConfig, saveSyncConfig } from '../storage/credentials';
import {
  loadAllProjects,
  loadLibraryIndex,
  loadPaperHighlights,
  savePaperHighlights,
  saveProject,
} from '../storage/workspace';
import {
  downloadPDFOnDemand,
  syncWorkspaceMobile,
  verifyWebDAVSync,
} from '../sync/syncEngine';

interface ShokoContextValue {
  loading: boolean;
  syncing: boolean;
  syncConfig: SyncConfig;
  lastReport: SyncReport | null;
  library: LibraryIndex;
  projects: ProjectOverview[];
  reloadLocal: () => Promise<void>;
  updateSyncConfig: (cfg: SyncConfig) => Promise<void>;
  verifyConnection: (cfg: SyncConfig) => Promise<string>;
  syncNow: (overrideCfg?: SyncConfig) => Promise<SyncReport>;
  fetchPaperPDF: (pdfFile: string) => Promise<string>;
  getHighlights: (paperId: string) => Promise<LibraryHighlight[]>;
  addPaperNote: (paperId: string, page: number, text: string, comment: string, color?: string) => Promise<LibraryHighlight[]>;
  addProjectQuickNote: (slug: string, content: string, color?: string) => Promise<void>;
}

const ShokoContext = createContext<ShokoContextValue | null>(null);

export const ShokoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncConfig, setSyncConfig] = useState<SyncConfig>({ url: '', username: '', password: '' });
  const [lastReport, setLastReport] = useState<SyncReport | null>(null);
  const [library, setLibrary] = useState<LibraryIndex>({ folders: [], papers: [] });
  const [projects, setProjects] = useState<ProjectOverview[]>([]);

  const reloadLocal = useCallback(async () => {
    const [lib, projs] = await Promise.all([loadLibraryIndex(), loadAllProjects()]);
    setLibrary(lib);
    setProjects(projs);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const cfg = await loadSyncConfig();
        setSyncConfig(cfg);
        await reloadLocal();
      } finally {
        setLoading(false);
      }
    })();
  }, [reloadLocal]);

  const updateSyncConfig = useCallback(async (cfg: SyncConfig) => {
    setSyncConfig(cfg);
    await saveSyncConfig(cfg);
  }, []);

  const verifyConnection = useCallback(async (cfg: SyncConfig) => {
    return verifyWebDAVSync(cfg);
  }, []);

  const syncNow = useCallback(
    async (overrideCfg?: SyncConfig) => {
      const activeCfg = overrideCfg || syncConfig;
      setSyncing(true);
      try {
        const report = await syncWorkspaceMobile(activeCfg);
        const updatedCfg: SyncConfig = { ...activeCfg, lastSyncAt: report.syncedAt };
        setSyncConfig(updatedCfg);
        await saveSyncConfig(updatedCfg);
        setLastReport(report);
        await reloadLocal();
        return report;
      } finally {
        setSyncing(false);
      }
    },
    [syncConfig, reloadLocal]
  );

  const fetchPaperPDF = useCallback(
    async (pdfFile: string) => {
      return downloadPDFOnDemand(syncConfig, pdfFile);
    },
    [syncConfig]
  );

  const getHighlights = useCallback(async (paperId: string) => {
    return loadPaperHighlights(paperId);
  }, []);

  const addPaperNote = useCallback(
    async (paperId: string, page: number, text: string, comment: string, color = 'yellow') => {
      const existing = await loadPaperHighlights(paperId);
      const next: LibraryHighlight = {
        id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        page: Math.max(1, page || 1),
        text: text.trim(),
        comment: comment.trim() || undefined,
        color,
        kind: 'thought',
        created_at: new Date().toISOString(),
      };
      const updated = [...existing, next];
      await savePaperHighlights(paperId, updated);
      return updated;
    },
    []
  );

  const addProjectQuickNote = useCallback(
    async (slug: string, content: string, color = 'yellow') => {
      const target = projects.find((p) => p.project.slug === slug);
      if (!target) return;
      const newNote: QuickNote = {
        id: `qn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        content: content.trim(),
        color,
        created_at: new Date().toISOString(),
      };
      const updatedProject = {
        ...target.project,
        quick_notes: [newNote, ...(target.project.quick_notes || [])],
      };
      await saveProject(updatedProject);
      await reloadLocal();
    },
    [projects, reloadLocal]
  );

  return (
    <ShokoContext.Provider
      value={{
        loading,
        syncing,
        syncConfig,
        lastReport,
        library,
        projects,
        reloadLocal,
        updateSyncConfig,
        verifyConnection,
        syncNow,
        fetchPaperPDF,
        getHighlights,
        addPaperNote,
        addProjectQuickNote,
      }}
    >
      {children}
    </ShokoContext.Provider>
  );
};

export function useShoko(): ShokoContextValue {
  const ctx = useContext(ShokoContext);
  if (!ctx) {
    throw new Error('useShoko must be used inside ShokoProvider');
  }
  return ctx;
}
