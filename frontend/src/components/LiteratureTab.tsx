import React, { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Check,
  ExternalLink,
  Plus,
  Search,
  Trash2,
  Edit3,
  Database,
  X,
  RefreshCw,
  FileText,
  FolderDown,
  Layers,
  List,
  BookMarked,
} from 'lucide-react';
import {
  LibraryPaper,
  LiteratureItem,
  ProjectBundle,
  ZoteroCollection,
  ZoteroEntry,
  ZoteroStatus,
} from '../types';
import {
  EnsureLibraryPaper,
  GetLibraryIndex,
  GetZoteroPaperDetails,
  ImportZoteroCollection,
  ListZoteroCollections,
  SearchZotero,
} from '../../wailsjs/go/main/App';
import { PaperReaderDrawer } from './PaperReaderDrawer';
import { LiteratureSynthesisView } from './LiteratureSynthesisView';
import { InAppPDFReader } from './InAppPDFReader';
import { backdropMouseDown, useEscapeDismiss } from '../hooks/useEscapeDismiss';
import { useConfirm } from './ConfirmProvider';

interface Props {
  bundle: ProjectBundle;
  libraryPapers?: LibraryPaper[];
  zoteroStatus: ZoteroStatus | null;
  rqFilter: string;
  onClearRQFilter: () => void;
  onSaveLiterature: (items: LiteratureItem[]) => Promise<void>;
  onReloadBundle: () => Promise<void>;
  onOpenExternal: (url: string) => void;
  onOpenSettings: () => void;
}

const ROLE_STYLES: Record<string, { label: string; dot: string }> = {
  motivation: { label: 'Motivation', dot: 'bg-sky-500' },
  gap: { label: 'Gap / Evidence', dot: 'bg-amber-500' },
  baseline: { label: 'Baseline', dot: 'bg-blue-600' },
  method: { label: 'Method', dot: 'bg-emerald-600' },
  dataset: { label: 'Dataset', dot: 'bg-zinc-500' },
};

export const LiteratureTab: React.FC<Props> = ({
  bundle,
  libraryPapers,
  zoteroStatus,
  rqFilter,
  onClearRQFilter,
  onSaveLiterature,
  onReloadBundle,
  onOpenExternal,
  onOpenSettings,
}) => {
  const { project, literature, rqs } = bundle;
  const confirm = useConfirm();
  const [viewMode, setViewMode] = useState<'papers' | 'synthesis'>('papers');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Reading & Notes Drawer + In-App PDF Reader
  const [activePaperId, setActivePaperId] = useState<string | null>(null);
  const activePaper = literature.find((l) => l.id === activePaperId) || null;
  const [inAppReaderPaper, setInAppReaderPaper] = useState<LibraryPaper | null>(null);
  const [readerSource, setReaderSource] = useState('');
  const [openingPaperId, setOpeningPaperId] = useState<string | null>(null);
  const readerLinkSave = useRef<Promise<void> | undefined>(undefined);

  // Shoko Library Picker modal
  const [showLibPicker, setShowLibPicker] = useState(false);
  const [libPapers, setLibPapers] = useState<LibraryPaper[]>([]);
  const [libQuery, setLibQuery] = useState('');
  useEscapeDismiss(showLibPicker, () => setShowLibPicker(false));

  // Metadata Edit modal
  const [editing, setEditing] = useState<LiteratureItem | null>(null);
  const [isNew, setIsNew] = useState(false);

  // Zotero Picker & Collection Import modal
  const [showZotero, setShowZotero] = useState(false);
  const [zQuery, setZQuery] = useState('');
  const [zColKey, setZColKey] = useState<string>('');
  const [zImportRole, setZImportRole] = useState<string>('gap');
  const [zCols, setZCols] = useState<ZoteroCollection[]>([]);
  const [zItems, setZItems] = useState<ZoteroEntry[]>([]);
  const [zLoading, setZLoading] = useState(false);
  const [zImporting, setZImporting] = useState(false);
  const [zError, setZError] = useState('');
  const [importBanner, setImportBanner] = useState('');
  useEscapeDismiss(showZotero, () => setShowZotero(false));
  useEscapeDismiss(!!editing, () => setEditing(null));

  const loadZoteroData = async (q: string, colKey: string) => {
    setZLoading(true);
    setZError('');
    try {
      const items = await SearchZotero(q, colKey, 60);
      setZItems((items as unknown as ZoteroEntry[]) || []);
    } catch (err: any) {
      setZError(err?.toString() || 'Unable to read Zotero');
      setZItems([]);
    } finally {
      setZLoading(false);
    }
  };

  useEffect(() => {
    if (!showZotero) return;
    ListZoteroCollections()
      .then((cols) => setZCols((cols as unknown as ZoteroCollection[]) || []))
      .catch(() => setZCols([]));
    loadZoteroData(zQuery, zColKey);
  }, [showZotero]);

  const handleImportCollection = async () => {
    if (!zColKey) return;
    setZImporting(true);
    setZError('');
    try {
      const count = await ImportZoteroCollection(project.slug, zColKey, zImportRole);
      await onReloadBundle();
      setShowZotero(false);
      const colName = zCols.find((c) => c.key === zColKey)?.name || 'Collection';
      setImportBanner(
        count > 0
          ? `Đã import ${count} paper từ Zotero collection "${colName}" (kèm link PDF & highlights).`
          : `Tất cả paper trong "${colName}" đã có sẵn trong project.`
      );
      setTimeout(() => setImportBanner(''), 4000);
    } catch (err: any) {
      setZError(err?.toString() || 'Import collection thất bại');
    } finally {
      setZImporting(false);
    }
  };

  const handleCopyCite = (item: LiteratureItem, e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(`\\cite{${item.citeKey}}`);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleOpenInAppReader = async (item: LiteratureItem, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (openingPaperId !== null) return;
    setOpeningPaperId(item.id);
    setImportBanner('');
    try {
      const libPaper = (await EnsureLibraryPaper(item as any)) as unknown as LibraryPaper;
      if (!libPaper?.id) throw new Error('Paper could not be found in Shoko Library.');
      const source = [item.pdfUri, item.url].map((link) => link?.trim()).find((link) =>
        link && /^(https?:\/\/|zotero:\/\/)/i.test(link));
      setReaderSource(source || '');
      setInAppReaderPaper(libPaper);
      if (item.libraryPaperId !== libPaper.id) {
        readerLinkSave.current = onSaveLiterature(
          literature.map((l) => (l.id === item.id ? { ...l, libraryPaperId: libPaper.id } : l))
        ).catch((err) => setImportBanner(`Could not link the paper to the project: ${err}`));
      }
    } catch (err) {
      setImportBanner(`Could not open PDF reader: ${err}`);
    } finally {
      setOpeningPaperId(null);
    }
  };

  const openLibraryPicker = async () => {
    setShowLibPicker(true);
    if (libraryPapers && libraryPapers.length > 0) {
      setLibPapers(libraryPapers);
      return;
    }
    try {
      const idx = await GetLibraryIndex();
      setLibPapers((idx?.papers as unknown as LibraryPaper[]) || []);
    } catch {
      setLibPapers([]);
    }
  };

  const linkedPaperKeys = React.useMemo(() => {
    const ids = new Set<string>();
    const cites = new Set<string>();
    for (const l of literature) {
      if (l.libraryPaperId) ids.add(l.libraryPaperId);
      if (l.citeKey) cites.add(l.citeKey);
    }
    return { ids, cites };
  }, [literature]);

  const filteredLibPickerPapers = React.useMemo(() => {
    if (!showLibPicker) return [];
    const q = libQuery.trim().toLowerCase();
    const out: LibraryPaper[] = [];
    for (const p of libPapers) {
      if (
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.authors.toLowerCase().includes(q) ||
        p.citeKey.toLowerCase().includes(q)
      ) {
        out.push(p);
        if (out.length >= 60) break;
      }
    }
    return out;
  }, [showLibPicker, libPapers, libQuery]);

  const attachFromShokoLibrary = (lp: LibraryPaper) => {
    setShowLibPicker(false);
    setEditing({
      id: `lit-${Date.now()}`,
      libraryPaperId: lp.id,
      zoteroKey: lp.zoteroKey || '',
      citeKey: lp.citeKey,
      title: lp.title,
      authors: lp.authors,
      year: lp.year,
      venue: lp.venue || '',
      doi: lp.doi || '',
      url: lp.url || '',
      zoteroUri: '',
      role: 'gap',
      rqIds: rqFilter ? [rqFilter] : [],
      summary: lp.summary || '',
      limitations: lp.limitations || '',
      evidenceQuote: '',
      notes: [],
      tags: lp.tags || [],
      addedAt: new Date().toISOString(),
    });
    setIsNew(true);
  };

  const attachFromZotero = async (entry: ZoteroEntry) => {
    setShowZotero(false);
    let pdfAttachKey = '';
    let pdfUri = '';
    let notes = [] as any[];
    try {
      const details = await GetZoteroPaperDetails(entry.key);
      pdfAttachKey = details.pdfAttachKey || '';
      pdfUri = details.pdfUri || '';
      notes = (details.annotations as any[]) || [];
    } catch {
      // ok if no pdf
    }
    setEditing({
      id: `lit-${entry.key}`,
      zoteroKey: entry.key,
      pdfAttachKey,
      pdfUri,
      citeKey: entry.citeKey,
      title: entry.title,
      authors: entry.authors,
      year: entry.year,
      venue: entry.venue,
      doi: entry.doi,
      url: entry.url,
      zoteroUri: entry.zoteroUri,
      role: zImportRole || 'gap',
      rqIds: rqFilter ? [rqFilter] : [],
      summary: '',
      limitations: '',
      evidenceQuote: '',
      notes,
      tags: entry.tags || [],
      addedAt: new Date().toISOString(),
    });
    setIsNew(true);
  };

  const openManualAdd = () => {
    setEditing({
      id: `lit-${Date.now()}`,
      zoteroKey: '',
      citeKey: '',
      title: '',
      authors: '',
      year: new Date().getFullYear().toString(),
      venue: '',
      doi: '',
      url: '',
      zoteroUri: '',
      role: 'gap',
      rqIds: rqFilter ? [rqFilter] : [],
      summary: '',
      limitations: '',
      evidenceQuote: '',
      notes: [],
      tags: [],
      addedAt: new Date().toISOString(),
    });
    setIsNew(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.title.trim()) return;
    const cleaned: LiteratureItem = {
      ...editing,
      citeKey: editing.citeKey.trim() || `paper${editing.year || ''}`,
    };
    const next = isNew
      ? [cleaned, ...literature]
      : literature.map((l) => (l.id === cleaned.id ? cleaned : l));
    await onSaveLiterature(next);
    setEditing(null);
  };

  const handleUpdateSingleItem = async (updated: LiteratureItem) => {
    await onSaveLiterature(literature.map((l) => (l.id === updated.id ? updated : l)));
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const item = literature.find((l) => l.id === id);
    const ok = await confirm({
      title: `Remove paper "${item?.citeKey || ''}"?`,
      message: item?.title || 'This removes the paper and its notes from this project (your Zotero library is untouched).',
    });
    if (!ok) return;
    if (activePaperId === id) setActivePaperId(null);
    await onSaveLiterature(literature.filter((l) => l.id !== id));
  };

  const toggleRQOnEditing = (rqId: string) => {
    if (!editing) return;
    const exists = editing.rqIds.includes(rqId);
    setEditing({
      ...editing,
      rqIds: exists ? editing.rqIds.filter((r) => r !== rqId) : [...editing.rqIds, rqId],
    });
  };

  const filtered = literature.filter((item) => {
    if (rqFilter && !item.rqIds?.includes(rqFilter)) return false;
    if (roleFilter !== 'all' && item.role !== roleFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.authors.toLowerCase().includes(q) ||
        item.citeKey.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        (item.limitations || '').toLowerCase().includes(q) ||
        (item.notes || []).some((n) => n.content.toLowerCase().includes(q))
      );
    }
    return true;
  });

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Mode Switcher: Papers vs Synthesis */}
          <div className="inline-flex rounded-md border border-zinc-200 bg-zinc-100/80 p-0.5 h-8">
            <button
              onClick={() => setViewMode('papers')}
              className={`inline-flex items-center gap-1.5 px-2.5 text-xs font-medium rounded transition cursor-pointer ${
                viewMode === 'papers'
                  ? 'bg-white text-zinc-950 shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Papers
            </button>
            <button
              onClick={() => setViewMode('synthesis')}
              className={`inline-flex items-center gap-1.5 px-2.5 text-xs font-medium rounded transition cursor-pointer ${
                viewMode === 'synthesis'
                  ? 'bg-white text-zinc-950 shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Synthesis
            </button>
          </div>

          {viewMode === 'papers' && (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter papers, notes..."
                  className="h-8 pl-8 pr-3 text-xs bg-white border border-zinc-200 rounded-md w-52 focus:outline-none focus:border-blue-600"
                />
              </div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="h-8 px-2.5 text-xs bg-white border border-zinc-200 rounded-md text-zinc-700 focus:outline-none focus:border-blue-600"
              >
                <option value="all">All roles</option>
                <option value="motivation">Motivation</option>
                <option value="gap">Gap / Evidence</option>
                <option value="baseline">Baseline</option>
                <option value="method">Method</option>
                <option value="dataset">Dataset</option>
              </select>
            </>
          )}

          {rqFilter && (
            <span className="h-8 inline-flex items-center gap-1 text-xs font-medium px-2.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
              {rqFilter}
              <button onClick={onClearRQFilter} className="hover:text-blue-950 cursor-pointer">
                <X className="w-3 h-3" />
              </button>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={openLibraryPicker}
            className="h-8 inline-flex items-center gap-1.5 px-3 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-xs transition cursor-pointer"
          >
            <BookMarked className="w-3.5 h-3.5" />
            From Library
          </button>
          <button
            onClick={() => (zoteroStatus?.connected ? setShowZotero(true) : onOpenSettings())}
            className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-md text-xs font-medium text-zinc-700 bg-white hover:bg-zinc-50 border border-zinc-300 transition cursor-pointer"
          >
            <Database className="w-3.5 h-3.5 text-zinc-500" />
            {zoteroStatus?.connected
              ? `Zotero (${zoteroStatus.itemCount})`
              : 'Zotero'}
          </button>
          <button
            onClick={openManualAdd}
            className="h-8 inline-flex items-center gap-1 px-2.5 rounded-md text-xs font-medium text-zinc-700 bg-white hover:bg-zinc-50 border border-zinc-300 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Manual
          </button>
        </div>
      </div>

      {importBanner && (
        <div className="px-3.5 py-2 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{importBanner}</span>
          <button onClick={() => setImportBanner('')} className="text-emerald-600 hover:text-emerald-900 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* View 1: Synthesis Mode */}
      {viewMode === 'synthesis' ? (
        <LiteratureSynthesisView
          bundle={bundle}
          onSelectPaper={(paper) => setActivePaperId(paper.id)}
        />
      ) : (
        /* View 2: Clean Scannable Paper List (click any paper to open Reading & Notes Drawer) */
        <>
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-400 border border-dashed border-zinc-200 rounded-lg">
              No papers yet. Click <strong>From Zotero</strong> to pick a paper or import an entire Zotero collection.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200/80 border-t border-b border-zinc-200/80">
              {filtered.map((item) => {
                const roleStyle = ROLE_STYLES[item.role] || ROLE_STYLES.gap;
                const noteCount = (item.notes || []).length;

                return (
                  <div
                    key={item.id}
                    onClick={() => setActivePaperId(item.id)}
                    className="py-3 px-2 -mx-2 rounded group hover:bg-zinc-50/90 transition cursor-pointer flex items-start justify-between gap-4"
                  >
                    <div className="space-y-1 flex-1 min-w-0">
                      <h4 className="text-[14px] font-semibold text-zinc-950 group-hover:text-blue-700 transition leading-snug">
                        {item.title}
                      </h4>
                      <div className="flex items-center gap-2 flex-wrap text-xs text-zinc-500">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 border border-zinc-200/90">
                          <span className={`w-1.5 h-1.5 rounded-full ${roleStyle.dot}`} />
                          {roleStyle.label}
                        </span>
                        <code className="font-mono text-[11px] text-zinc-600">{item.citeKey}</code>
                        {item.venue && (
                          <span className="text-zinc-500 truncate max-w-[240px]">· {item.venue}</span>
                        )}
                        {item.year && <span className="text-zinc-400">({item.year})</span>}
                        {(item.rqIds || []).map((rqId) => (
                          <span
                            key={rqId}
                            className="font-mono text-[10.5px] font-medium px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-800 border border-zinc-200"
                          >
                            {rqId}
                          </span>
                        ))}
                        {noteCount > 0 && (
                          <span className="text-[11px] font-medium text-zinc-600">
                            · {noteCount} notes
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Right Quick Actions */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => handleOpenInAppReader(item, e)}
                        disabled={openingPaperId !== null}
                        aria-busy={openingPaperId === item.id}
                        className="h-7 inline-flex items-center gap-1 px-2.5 text-[11px] font-medium text-white bg-blue-600 hover:bg-blue-700 rounded transition cursor-pointer disabled:cursor-wait disabled:opacity-60"
                        title="Đọc PDF & Highlight trực tiếp trong Shoko"
                      >
                        <FileText className="w-3 h-3" />
                        {openingPaperId === item.id ? 'Opening PDF…' : 'Read PDF'}
                      </button>
                      <button
                        onClick={(e) => handleCopyCite(item, e)}
                        className="h-7 inline-flex items-center gap-1 px-2 text-[11px] font-mono text-zinc-700 hover:text-zinc-950 bg-white hover:bg-zinc-100 border border-zinc-200 rounded transition cursor-pointer"
                        title="Copy \cite{...}"
                      >
                        {copiedId === item.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            \cite
                          </>
                        )}
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditing({ ...item, rqIds: [...(item.rqIds || [])] });
                          setIsNew(false);
                        }}
                        className="p-1.5 text-zinc-400 hover:text-zinc-800 rounded hover:bg-zinc-200/60 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={(e) => handleDelete(item.id, e)}
                        className="p-1.5 text-zinc-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <p className="text-[11px] text-zinc-400">
            Bấm vào bất kỳ bài báo nào để mở bảng ghi chú & đồng bộ highlight từ Zotero PDF, hoặc chuyển sang <strong>Synthesis</strong> để tổng hợp toàn bộ ý.
          </p>
        </>
      )}

      {/* In-App PDF Reader & Highlight Annotator */}
      {inAppReaderPaper && (
        <InAppPDFReader
          paper={inAppReaderPaper}
          pdfSource={readerSource}
          onPaperUpdated={(updated) => setInAppReaderPaper(updated)}
          onClose={() => {
            setInAppReaderPaper(null);
            void (readerLinkSave.current ?? Promise.resolve()).then(onReloadBundle);
          }}
        />
      )}

      {/* Shoko Global Library Picker Modal */}
      {showLibPicker && (
        <div
          onMouseDown={backdropMouseDown(() => setShowLibPicker(false))}
          className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center z-50 p-4"
        >
          <div className="bg-white rounded-xl shadow-2xl border border-zinc-200 w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-200 bg-zinc-50/70 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">Pick from Shoko Library</h3>
              <button
                onClick={() => setShowLibPicker(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 border-b border-zinc-100 bg-zinc-50/40">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={libQuery}
                  onChange={(e) => setLibQuery(e.target.value)}
                  placeholder="Search Shoko Library..."
                  className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  autoFocus
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 px-5">
              {filteredLibPickerPapers.map((lp) => {
                  const already =
                    linkedPaperKeys.ids.has(lp.id) ||
                    (!!lp.citeKey && linkedPaperKeys.cites.has(lp.citeKey));
                  return (
                    <div key={lp.id} className="py-3 flex items-start justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                          <code className="font-mono text-zinc-700">{lp.citeKey}</code>
                          {lp.year && <span>· {lp.year}</span>}
                          {lp.pdfFile && (
                            <span className="text-emerald-700 font-medium">· Local PDF</span>
                          )}
                        </div>
                        <div className="text-xs font-medium text-zinc-900">{lp.title}</div>
                        {lp.authors && <div className="text-[11px] text-zinc-500">{lp.authors}</div>}
                      </div>
                      <button
                        disabled={already}
                        onClick={() => attachFromShokoLibrary(lp)}
                        className="shrink-0 h-7 px-2.5 text-xs font-medium rounded-md border transition cursor-pointer disabled:opacity-40 bg-white text-zinc-800 hover:bg-blue-600 hover:text-white hover:border-blue-600 border-zinc-300"
                      >
                        {already ? 'Linked' : 'Attach'}
                      </button>
                    </div>
                  );
                })}
              {filteredLibPickerPapers.length === 60 && (
                <div className="py-2 text-center text-[11px] text-zinc-400">
                  Showing first 60 matches — refine your search to narrow results.
                </div>
              )}
              {libPapers.length === 0 && (
                <div className="py-10 text-center text-xs text-zinc-400">
                  Shoko Library đang trống. Mở mục <strong>Library</strong> trên Sidebar để thêm paper từ arXiv, DOI, PDF hoặc Zotero.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Paper Reading & Atomic Notes Drawer */}
      {activePaper && (
        <PaperReaderDrawer
          item={activePaper}
          rqs={rqs}
          onUpdateItem={handleUpdateSingleItem}
          onOpenEditMetadata={() => {
            setEditing({ ...activePaper, rqIds: [...(activePaper.rqIds || [])] });
            setIsNew(false);
          }}
          onOpenInAppReader={() => {
            const target = activePaper;
            setActivePaperId(null);
            handleOpenInAppReader(target);
          }}
          onOpenExternal={onOpenExternal}
          onClose={() => setActivePaperId(null)}
        />
      )}

      {/* Zotero Picker & Collection Batch Import Modal */}
      {showZotero && (
        <div
          onMouseDown={backdropMouseDown(() => setShowZotero(false))}
          className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center z-50 p-4"
        >
          <div className="bg-white rounded-xl shadow-2xl border border-zinc-200 w-full max-w-3xl max-h-[84vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-200 flex items-center justify-between bg-zinc-50/70">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900">
                  Zotero Library ({zoteroStatus?.mode === 'api' ? 'Local API' : 'SQLite Snapshot'})
                </h3>
                <p className="text-[11px] text-zinc-500">
                  Chọn từng bài để gắn hoặc chọn một <strong>Collection</strong> để import toàn bộ vào project.
                </p>
              </div>
              <button
                onClick={() => setShowZotero(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search & Collection Selector */}
            <div className="p-3.5 border-b border-zinc-200 space-y-2.5 bg-zinc-50/40">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={zQuery}
                    onChange={(e) => setZQuery(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && loadZoteroData(zQuery, zColKey)}
                    placeholder="Search title, author, year, citekey..."
                    className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                    autoFocus
                  />
                </div>
                <select
                  value={zColKey}
                  onChange={(e) => {
                    const key = e.target.value;
                    setZColKey(key);
                    loadZoteroData(zQuery, key);
                  }}
                  className="h-9 px-2.5 text-xs bg-white border border-zinc-300 rounded-md max-w-[280px] focus:outline-none focus:border-blue-600"
                >
                  <option value="">All Collections</option>
                  {zCols.map((c) => {
                    const depth = c.depth || 0;
                    const prefix =
                      depth > 0 ? `${'\u00A0\u00A0\u00A0'.repeat(depth - 1)}\u00A0└\u00A0` : '';
                    return (
                      <option key={c.key} value={c.key}>
                        {prefix}
                        {c.name}
                      </option>
                    );
                  })}
                </select>
                <button
                  onClick={() => loadZoteroData(zQuery, zColKey)}
                  className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-medium bg-zinc-900 text-white rounded-md hover:bg-zinc-800 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${zLoading ? 'animate-spin' : ''}`} />
                  Search
                </button>
              </div>

              {/* 1-Click Collection Batch Import Strip */}
              {zColKey && (
                <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-blue-50/80 border border-blue-200/80">
                  <div className="text-xs text-blue-900 truncate">
                    Collection:{' '}
                    <strong>
                      {(() => {
                        const selected = zCols.find((c) => c.key === zColKey);
                        return selected?.fullPath || selected?.name;
                      })()}
                    </strong>{' '}
                    <span className="text-blue-700">({zItems.length} papers shown)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={zImportRole}
                      onChange={(e) => setZImportRole(e.target.value)}
                      className="h-8 px-2 text-xs bg-white border border-blue-200 rounded-md text-zinc-700"
                      title="Default role for imported papers"
                    >
                      <option value="gap">Role: Gap / Evidence</option>
                      <option value="baseline">Role: Baseline</option>
                      <option value="motivation">Role: Motivation</option>
                      <option value="method">Role: Method</option>
                      <option value="dataset">Role: Dataset</option>
                    </select>
                    <button
                      disabled={zImporting}
                      onClick={handleImportCollection}
                      className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md shadow-xs cursor-pointer disabled:opacity-60"
                    >
                      <FolderDown className="w-3.5 h-3.5" />
                      {zImporting ? 'Importing...' : 'Import Entire Collection'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Zotero Results List */}
            <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 px-5">
              {zError && (
                <div className="my-3 p-3 rounded bg-red-50 text-red-700 text-xs border border-red-200">
                  {zError}
                </div>
              )}
              {!zLoading && zItems.length === 0 && !zError && (
                <div className="text-center py-10 text-xs text-zinc-500">No matching papers.</div>
              )}
              {zItems.map((entry) => {
                const alreadyAdded = literature.some((l) => l.zoteroKey === entry.key);
                return (
                  <div key={entry.key} className="py-3 flex items-start justify-between gap-3">
                    <div className="space-y-0.5 flex-1 min-w-0">
                      <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                        <code className="font-mono text-zinc-700">{entry.citeKey}</code>
                        {entry.year && <span>· {entry.year}</span>}
                        {entry.venue && <span className="truncate">· {entry.venue}</span>}
                      </div>
                      <div className="text-xs font-medium text-zinc-900">{entry.title}</div>
                      {entry.authors && <div className="text-[11px] text-zinc-500">{entry.authors}</div>}
                    </div>
                    <button
                      disabled={alreadyAdded}
                      onClick={() => attachFromZotero(entry)}
                      className="shrink-0 h-7 px-2.5 text-xs font-medium rounded-md border transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed bg-white text-zinc-800 hover:bg-blue-600 hover:text-white hover:border-blue-600 border-zinc-300"
                    >
                      {alreadyAdded ? 'Attached' : 'Attach'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Paper Metadata Modal */}
      {editing && (
        <div
          onMouseDown={backdropMouseDown(() => setEditing(null))}
          className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center z-50 p-4"
        >
          <form
            onSubmit={handleSave}
            className="bg-white rounded-xl shadow-2xl border border-zinc-200 w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-zinc-100 flex items-center justify-between bg-zinc-50/70">
              <h3 className="text-sm font-semibold text-zinc-900">
                {isNew ? 'Attach Paper' : 'Edit Paper Metadata'}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 text-zinc-400 hover:text-zinc-700 rounded hover:bg-zinc-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Title</label>
                  <input
                    value={editing.title}
                    onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                    required
                    autoFocus
                  />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">CiteKey</label>
                    <input
                      value={editing.citeKey}
                      onChange={(e) => setEditing({ ...editing, citeKey: e.target.value })}
                      className="w-full h-9 px-3 text-xs font-mono border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Role</label>
                    <select
                      value={editing.role}
                      onChange={(e) => setEditing({ ...editing, role: e.target.value })}
                      className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md bg-white focus:outline-none focus:border-blue-600"
                    >
                      <option value="motivation">Motivation</option>
                      <option value="gap">Gap / Evidence</option>
                      <option value="baseline">Baseline</option>
                      <option value="method">Method</option>
                      <option value="dataset">Dataset</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Year</label>
                    <input
                      value={editing.year}
                      onChange={(e) => setEditing({ ...editing, year: e.target.value })}
                      className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Authors</label>
                    <input
                      value={editing.authors}
                      onChange={(e) => setEditing({ ...editing, authors: e.target.value })}
                      className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Venue</label>
                    <input
                      value={editing.venue}
                      onChange={(e) => setEditing({ ...editing, venue: e.target.value })}
                      className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-3.5 border-t border-zinc-100 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1.5">Linked Research Questions</label>
                  <div className="flex flex-wrap gap-1.5">
                    {rqs.map((rq) => {
                      const active = editing.rqIds.includes(rq.id);
                      return (
                        <button
                          type="button"
                          key={rq.id}
                          onClick={() => toggleRQOnEditing(rq.id)}
                          className={`px-2.5 py-1 rounded-md text-xs font-mono font-medium border transition cursor-pointer ${
                            active
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-blue-400'
                          }`}
                        >
                          {rq.id}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Core Idea / Summary</label>
                  <textarea
                    rows={2}
                    value={editing.summary}
                    onChange={(e) => setEditing({ ...editing, summary: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Limitations / Gap</label>
                  <textarea
                    rows={2}
                    value={editing.limitations || ''}
                    onChange={(e) => setEditing({ ...editing, limitations: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-zinc-100 grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-zinc-500 mb-1">PDF Link or File Path</label>
                  <input
                    value={editing.pdfUri || ''}
                    onChange={(e) => setEditing({ ...editing, pdfUri: e.target.value })}
                    placeholder="zotero://open-pdf/library/items/..."
                    className="w-full h-8 px-2.5 text-xs font-mono text-zinc-600 bg-zinc-50 border border-zinc-200 rounded-md focus:bg-white focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-zinc-500 mb-1">External URL / arXiv</label>
                  <input
                    value={editing.url}
                    onChange={(e) => setEditing({ ...editing, url: e.target.value })}
                    className="w-full h-8 px-2.5 text-xs text-zinc-600 bg-zinc-50 border border-zinc-200 rounded-md focus:bg-white focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-zinc-100 bg-zinc-50/70 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-200/60 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md shadow-xs cursor-pointer"
              >
                Save Paper
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
