import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  Search,
  FilePlus,
  Wand2,
  FileText,
  Trash2,
  Copy,
  Check,
  Download,
  Upload,
  Database,
  X,
  Paperclip,
  Info,
  StickyNote,
  Code2,
  ArrowUp,
  ArrowDown,
  AlignLeft,
  ChevronDown,
  ChevronUp,
  Plus,
  Tag,
  Folder,
  Library,
  CloudDownload,
} from 'lucide-react';
import {
  LibraryHighlight,
  LibraryIndex,
  LibraryPaper,
  ZoteroCollection,
  ZoteroStatus,
} from '../types';
import {
  ChooseAndAttachPDF,
  ChooseAndImportBibFile,
  DeleteLibraryPaper,
  ExportLibraryBibTeX,
  GetLibraryHighlights,
  GetPaperBibTeX,
  ImportBibTeXToLibrary,
  ImportPaperByIdentifier,
  ImportZoteroToLibrary,
  ListZoteroCollections,
  SaveLibraryPaper,
  SyncPaperPDFFromZotero,
  UploadPDFToNewPaper,
} from '../../wailsjs/go/main/App';
import { InAppPDFReader } from './InAppPDFReader';
import { PDFThumbnail } from './PDFThumbnail';
import { backdropMouseDown, useEscapeDismiss } from '../hooks/useEscapeDismiss';
import { useConfirm } from './ConfirmProvider';

interface Props {
  index: LibraryIndex;
  selectedFolder: string;
  selectedTag: string;
  activeTabId: string; // '__library__' or paper.id
  openTabIds: string[];
  zoteroStatus: ZoteroStatus | null;
  onOpenPaperTab: (paperId: string) => void;
  onClosePaperTab: (paperId: string) => void;
  onNotify: (msg: string) => void;
  onReloadLibrary: () => Promise<void>;
}

type SortKey = 'title' | 'authors' | 'year' | 'venue';

function formatShortCreator(authors: string): string {
  if (!authors || !authors.trim()) return '—';
  const parts = authors
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && !s.toLowerCase().includes('et al'));
  if (parts.length === 0) return authors;
  const lastName = (full: string) => {
    const words = full.split(/\s+/);
    return words[words.length - 1] || full;
  };
  if (parts.length === 1) return lastName(parts[0]);
  if (parts.length === 2) return `${lastName(parts[0])} and ${lastName(parts[1])}`;
  return `${lastName(parts[0])} et al.`;
}

interface PaperTableProps {
  papers: LibraryPaper[];
  selectedPaperId: string | null;
  onSelect: (id: string) => void;
  onOpen: (id: string) => void;
  sortKey: SortKey;
  sortAsc: boolean;
  toggleSort: (key: SortKey) => void;
}

const fastCollator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

const PaperTable = React.memo(function PaperTable({
  papers,
  selectedPaperId,
  onSelect,
  onOpen,
  sortKey,
  sortAsc,
  toggleSort,
  resetKey,
}: PaperTableProps & { resetKey: string }) {
  const viewport = React.useRef<HTMLDivElement>(null);
  const [topRow, setTopRow] = useState(0);
  const [rowHeight, setRowHeight] = useState(28);
  const [height, setHeight] = useState(840);
  const hasMeasuredRow = React.useRef(false);

  // Reset scroll position when filter/sort changes without unmounting the table or ResizeObserver.
  useEffect(() => {
    const container = viewport.current;
    if (container && container.scrollTop !== 0) {
      container.scrollTop = 0;
    }
    setTopRow(0);
  }, [resetKey]);

  // The app's zoom shortcuts change the root font size and thus the table's row height.
  React.useLayoutEffect(() => {
    const container = viewport.current;
    if (!container) return;
    const measure = () => {
      if (!container.clientHeight) return;
      setHeight(container.clientHeight);
      const measured = container.querySelector('tr[aria-rowindex]')?.getBoundingClientRect().height;
      if (measured && measured > 0) {
        hasMeasuredRow.current = true;
        setRowHeight(measured);
        setTopRow(Math.floor(container.scrollTop / measured));
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    const header = container.querySelector('thead');
    if (header) observer.observe(header);
    return () => observer.disconnect();
  }, []);

  // Measure row height once rows first appear if initially empty.
  React.useLayoutEffect(() => {
    if (hasMeasuredRow.current || papers.length === 0) return;
    const measured = viewport.current?.querySelector('tr[aria-rowindex]')?.getBoundingClientRect().height;
    if (measured && measured > 0) {
      hasMeasuredRow.current = true;
      setRowHeight(measured);
    }
  }, [papers.length]);

  const overscan = 8;
  const visibleCount = Math.ceil(height / rowHeight);
  const first = Math.max(0, Math.min(topRow, papers.length - visibleCount));
  const start = Math.max(0, first - overscan);
  const end = Math.min(papers.length, first + visibleCount + overscan);
  return (
    <div
      ref={viewport}
      className="flex-1 overflow-y-auto min-w-0 select-none"
      onScroll={(event) => setTopRow(Math.floor(event.currentTarget.scrollTop / rowHeight))}
    >
      <table aria-rowcount={papers.length + 1} className="w-full text-[12.5px] border-collapse table-fixed">
        <thead className="sticky top-0 z-10 bg-white border-b border-zinc-200 text-left text-[11px] font-medium text-zinc-500">
          <tr>
            <th
              onClick={() => toggleSort('title')}
              className="py-1.5 pl-3 pr-2 cursor-pointer hover:text-zinc-900 border-r border-zinc-100"
            >
              <span className="inline-flex items-center gap-1">
                Title
                {sortKey === 'title' &&
                  (sortAsc ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
              </span>
            </th>
            <th
              onClick={() => toggleSort('authors')}
              className="py-1.5 px-2 w-36 cursor-pointer hover:text-zinc-900 border-r border-zinc-100"
            >
              <span className="inline-flex items-center gap-1">
                Creator
                {sortKey === 'authors' &&
                  (sortAsc ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
              </span>
            </th>
            <th
              onClick={() => toggleSort('year')}
              className="py-1.5 px-2 w-16 cursor-pointer hover:text-zinc-900 border-r border-zinc-100"
            >
              <span className="inline-flex items-center gap-1">
                Year
                {sortKey === 'year' &&
                  (sortAsc ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
              </span>
            </th>
            <th
              onClick={() => toggleSort('venue')}
              className="py-1.5 px-2 w-36 cursor-pointer hover:text-zinc-900 border-r border-zinc-100"
            >
              <span className="inline-flex items-center gap-1">
                Publisher
                {sortKey === 'venue' &&
                  (sortAsc ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
              </span>
            </th>
            <th className="py-1.5 px-2 w-9 text-center" title="PDF Attachment">
              <Paperclip className="w-3 h-3 mx-auto text-zinc-400" />
            </th>
          </tr>
        </thead>
        <tbody>
          {start > 0 && (
            <tr aria-hidden="true" style={{ height: start * rowHeight }}><td colSpan={5} /></tr>
          )}
          {papers.length === 0 ? (
            <tr>
              <td colSpan={5} className="py-16 text-center text-xs text-zinc-400">
                No items in this view. Drag & drop PDFs here, click <strong>DOI / arXiv</strong>, or <strong>Import Zotero</strong>.
              </td>
            </tr>
          ) : (
            papers.slice(start, end).map((p, offset) => {
              const isSelected = p.id === selectedPaperId;
              return (
                <tr
                  key={p.id}
                  aria-rowindex={start + offset + 2}
                  onClick={() => onSelect(p.id)}
                  onDoubleClick={() => onOpen(p.id)}
                  className={`h-7 cursor-default transition-colors ${
                    isSelected
                      ? 'bg-blue-600 text-white'
                      : `hover:bg-blue-50/50 text-zinc-900 ${(start + offset) % 2 ? 'bg-zinc-50/75' : 'bg-white'}`
                  }`}
                >
                  <td className="pl-3 pr-2 truncate">
                    <span className="inline-flex items-center gap-1.5 max-w-full align-middle">
                      <FileText
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected ? 'text-blue-100' : 'text-zinc-400'
                        }`}
                      />
                      <span className="truncate">{p.title}</span>
                    </span>
                  </td>
                  <td
                    className={`px-2 truncate ${
                      isSelected ? 'text-blue-50' : 'text-zinc-600'
                    }`}
                  >
                    {formatShortCreator(p.authors)}
                  </td>
                  <td
                    className={`px-2 font-mono text-[11.5px] tabular-nums ${
                      isSelected ? 'text-blue-50' : 'text-zinc-500'
                    }`}
                  >
                    {p.year || '—'}
                  </td>
                  <td
                    className={`px-2 truncate ${
                      isSelected ? 'text-blue-50' : 'text-zinc-500'
                    }`}
                  >
                    {p.venue || '—'}
                  </td>
                  <td className="px-2 text-center">
                    {p.pdfFile ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpen(p.id);
                        }}
                        title="Open PDF in tab"
                        className={`inline-flex items-center justify-center p-0.5 rounded cursor-pointer ${
                          isSelected
                            ? 'text-white hover:bg-blue-500'
                            : 'text-red-500 hover:bg-red-50'
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <span className="text-[10px] opacity-25">·</span>
                    )}
                  </td>
                </tr>
              );
            })
          )}
          {end < papers.length && (
            <tr aria-hidden="true" style={{ height: (papers.length - end) * rowHeight }}><td colSpan={5} /></tr>
          )}
        </tbody>
      </table>
    </div>
  );
});

export const LibraryView: React.FC<Props> = React.memo(({
  index,
  selectedFolder,
  selectedTag,
  activeTabId,
  openTabIds,
  zoteroStatus,
  onOpenPaperTab,
  onClosePaperTab,
  onNotify,
  onReloadLibrary,
}) => {
  const confirm = useConfirm();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [sortKey, setSortKey] = useState<SortKey>('year');
  const [sortAsc, setSortAsc] = useState(false);

  const paperById = useMemo(() => {
    const map = new Map<string, LibraryPaper>();
    for (const p of index.papers) map.set(p.id, p);
    return map;
  }, [index.papers]);

  const [selectedPaperId, setSelectedPaperId] = useState<string | null>(null);
  const selectedPaper = selectedPaperId ? paperById.get(selectedPaperId) || null : null;

  // Right Inspector state (Zotero 7 Accordion Sections)
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    info: false,
    abstract: false,
    attachment: true,
    notes: false,
    collections: true,
    tags: false,
    bibtex: false,
  });
  const toggleSection = (key: string) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  const [addingTag, setAddingTag] = useState(false);
  const [newTagInput, setNewTagInput] = useState('');
  const [pickingFolder, setPickingFolder] = useState(false);

  const [editDraft, setEditDraft] = useState<LibraryPaper | null>(null);
  const [dirtyInfo, setDirtyInfo] = useState(false);
  const [selectedHighlights, setSelectedHighlights] = useState<LibraryHighlight[]>([]);
  const [selectedBibTeX, setSelectedBibTeX] = useState('');
  const [copiedMode, setCopiedMode] = useState('');

  // Magic Wand (DOI / arXiv) popover
  const [showMagicWand, setShowMagicWand] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [fetchingId, setFetchingId] = useState(false);

  // Modals
  const [showBibModal, setShowBibModal] = useState(false);
  const [rawBibInput, setRawBibInput] = useState('');
  const [exportBibModal, setExportBibModal] = useState<string | null>(null);
  const [showZoteroImport, setShowZoteroImport] = useState(false);
  const [zCols, setZCols] = useState<ZoteroCollection[]>([]);
  const [zColKey, setZColKey] = useState('');
  const [zImporting, setZImporting] = useState(false);

  useEscapeDismiss(showMagicWand, () => setShowMagicWand(false));
  useEscapeDismiss(showBibModal, () => setShowBibModal(false));
  useEscapeDismiss(!!exportBibModal, () => setExportBibModal(null));
  useEscapeDismiss(showZoteroImport, () => setShowZoteroImport(false));

  // Sync inspector draft whenever selected paper changes
  useEffect(() => {
    if (!selectedPaper) {
      setEditDraft(null);
      setDirtyInfo(false);
      setSelectedHighlights([]);
      setSelectedBibTeX('');
      return;
    }
    setEditDraft({ ...selectedPaper, tags: [...(selectedPaper.tags || [])] });
    setDirtyInfo(false);
    setSelectedHighlights([]);
    setSelectedBibTeX('');
  }, [selectedPaperId, selectedPaper?.updatedAt]);

  // Lazy-load highlights only when the Notes accordion is open (with race guard).
  useEffect(() => {
    if (!selectedPaper || !openSections.notes) return;
    let cancelled = false;
    GetLibraryHighlights(selectedPaper.id)
      .then((h) => {
        if (!cancelled) setSelectedHighlights((h as unknown as LibraryHighlight[]) || []);
      })
      .catch(() => {
        if (!cancelled) setSelectedHighlights([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPaper?.id, selectedPaper?.updatedAt, openSections.notes]);

  // Lazy-load BibTeX only when the BibTeX accordion is open (with race guard).
  useEffect(() => {
    if (!selectedPaper || !openSections.bibtex) return;
    let cancelled = false;
    GetPaperBibTeX(selectedPaper.id)
      .then((b) => {
        if (!cancelled) setSelectedBibTeX(b);
      })
      .catch(() => {
        if (!cancelled) setSelectedBibTeX('');
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPaper?.id, selectedPaper?.updatedAt, openSections.bibtex]);

  const currentRealFolderId =
    selectedFolder !== '__all__' && selectedFolder !== '__pdf__' ? selectedFolder : '';

  // Precompute lowercased search haystacks once per library update (avoids ~35k allocations/keystroke).
  const searchHaystackById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of index.papers) {
      map.set(
        p.id,
        `${p.title}\0${p.authors}\0${p.citeKey}\0${p.venue || ''}\0${p.year || ''}\0${p.doi || ''}\0${(p.tags || []).join('\0')}`.toLowerCase()
      );
    }
    return map;
  }, [index.papers]);

  // Collect folder + all descendant subfolder IDs so clicking a parent folder shows nested items too!
  const matchingFolderIds = useMemo(() => {
    if (!currentRealFolderId) return null;
    const set = new Set<string>([currentRealFolderId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const f of index.folders) {
        if (f.parentId && set.has(f.parentId) && !set.has(f.id)) {
          set.add(f.id);
          changed = true;
        }
      }
    }
    return set;
  }, [currentRealFolderId, index.folders]);

  const sortedPapers = useMemo(() => {
    const list = index.papers.filter((p) => {
      if (selectedFolder === '__pdf__' && !p.pdfFile) return false;
      if (matchingFolderIds && (!p.folderId || !matchingFolderIds.has(p.folderId))) return false;
      return !selectedTag || (p.tags || []).includes(selectedTag);
    });
    return list.sort((a, b) => {
      const av = String(a[sortKey] || '');
      const bv = String(b[sortKey] || '');
      const cmp = fastCollator.compare(av, bv);
      return sortAsc ? cmp : -cmp;
    });
  }, [index.papers, selectedFolder, matchingFolderIds, selectedTag, sortKey, sortAsc]);

  const filteredAndSorted = useMemo(() => {
    const trimmed = deferredSearch.trim();
    if (!trimmed) return sortedPapers;
    const q = trimmed.toLowerCase();
    return sortedPapers.filter((p) => (searchHaystackById.get(p.id) || '').includes(q));
  }, [sortedPapers, deferredSearch, searchHaystackById]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(key === 'title' || key === 'authors');
    }
  };

  // --- Actions ---
  const handleCreateManualItem = async () => {
    const saved = (await SaveLibraryPaper({
      id: '',
      folderId: currentRealFolderId,
      citeKey: '',
      itemType: 'article',
      title: 'Untitled Paper',
      authors: '',
      year: String(new Date().getFullYear()),
      venue: '',
      tags: [],
      addedAt: '',
      updatedAt: '',
    } as any)) as unknown as LibraryPaper;
    await onReloadLibrary();
    setSelectedPaperId(saved.id);
    setOpenSections((prev) => ({ ...prev, info: true }));
    onNotify('Created new item');
  };

  const handleFetchByIdentifier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) return;
    setFetchingId(true);
    try {
      const saved = (await ImportPaperByIdentifier(
        identifier.trim(),
        currentRealFolderId
      )) as unknown as LibraryPaper;
      setIdentifier('');
      setShowMagicWand(false);
      await onReloadLibrary();
      setSelectedPaperId(saved.id);
      onNotify(
        saved.pdfFile
          ? `Fetched "${saved.citeKey}" + PDF`
          : `Fetched "${saved.citeKey}"`
      );
    } catch (err: any) {
      onNotify(err?.toString() || 'Failed to fetch DOI/arXiv');
    } finally {
      setFetchingId(false);
    }
  };

  const handleDropFiles = async (e: React.DragEvent) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files || []).filter((f) =>
      f.name.toLowerCase().endsWith('.pdf')
    );
    if (files.length === 0) return;

    let lastId = '';
    // Stream raw PDF bytes directly over HTTP (avoids 4x Base64/JSON IPC memory & main-thread decode).
    await Promise.all(
      files.map(async (file) => {
        try {
          const qs = new URLSearchParams({ filename: file.name, folderId: currentRealFolderId });
          const resp = await fetch(`/local-pdf-upload?${qs.toString()}`, {
            method: 'POST',
            body: file,
          });
          if (resp.ok) {
            const saved = (await resp.json()) as LibraryPaper;
            if (saved?.id) lastId = saved.id;
            return;
          }
        } catch {}
        // Fallback to Wails IPC if HTTP upload endpoint is unavailable
        await new Promise<void>((resolve) => {
          const reader = new FileReader();
          reader.onload = async () => {
            try {
              const b64 = String(reader.result || '');
              const saved = (await UploadPDFToNewPaper(
                file.name,
                b64,
                currentRealFolderId
              )) as unknown as LibraryPaper;
              if (saved?.id) lastId = saved.id;
            } finally {
              resolve();
            }
          };
          reader.readAsDataURL(file);
        });
      })
    );
    await onReloadLibrary();
    if (lastId) setSelectedPaperId(lastId);
    onNotify(`Added ${files.length} PDF(s)`);
  };

  const handleSaveInspector = async () => {
    if (!editDraft) return;
    await SaveLibraryPaper(editDraft as any);
    setDirtyInfo(false);
    await onReloadLibrary();
    const bib = await GetPaperBibTeX(editDraft.id);
    setSelectedBibTeX(bib);
    onNotify('Saved metadata');
  };

  const handleDeleteSelected = async (p: LibraryPaper) => {
    const ok = await confirm({
      title: `Delete "${p.citeKey || p.title}"?`,
      message: 'This removes the item, its local PDF copy, and its highlights from Library.',
    });
    if (!ok) return;
    await DeleteLibraryPaper(p.id);
    onClosePaperTab(p.id);
    if (selectedPaperId === p.id) setSelectedPaperId(null);
    await onReloadLibrary();
    onNotify('Item deleted');
  };

  const [fetchingWebDAV, setFetchingWebDAV] = useState(false);

  const handleFetchPDFFromZotero = async (paperId: string) => {
    setFetchingWebDAV(true);
    try {
      await SyncPaperPDFFromZotero(paperId);
      await onReloadLibrary();
      onNotify('PDF downloaded from Zotero / WebDAV');
    } catch (err: any) {
      onNotify(`PDF fetch failed: ${err}`);
    } finally {
      setFetchingWebDAV(false);
    }
  };

  const handleAddInspectorTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = newTagInput.trim();
    if (!t || !editDraft) return;
    if ((editDraft.tags || []).includes(t)) {
      setNewTagInput('');
      return;
    }
    const next = { ...editDraft, tags: [...(editDraft.tags || []), t] };
    setEditDraft(next);
    setNewTagInput('');
    await SaveLibraryPaper(next as any);
    await onReloadLibrary();
  };

  const handleRemoveInspectorTag = async (tag: string) => {
    if (!editDraft) return;
    const next = { ...editDraft, tags: (editDraft.tags || []).filter((x) => x !== tag) };
    setEditDraft(next);
    await SaveLibraryPaper(next as any);
    await onReloadLibrary();
  };

  const handleQuickChangeFolder = async (folderId: string) => {
    if (!editDraft) return;
    const next = { ...editDraft, folderId };
    setEditDraft(next);
    setPickingFolder(false);
    await SaveLibraryPaper(next as any);
    await onReloadLibrary();
    onNotify('Collection updated');
  };

  const getFolderBreadcrumb = (folderId?: string): string[] => {
    if (!folderId) return [];
    const byId = new Map(index.folders.map((f) => [f.id, f]));
    const chain: string[] = [];
    const visited = new Set<string>();
    let cur = byId.get(folderId);
    while (cur && !visited.has(cur.id)) {
      visited.add(cur.id);
      chain.unshift(cur.name);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    return chain;
  };

  const handleAttachPDF = async (paperId: string) => {
    const updated = (await ChooseAndAttachPDF(paperId)) as unknown as LibraryPaper;
    if (updated?.id) {
      await onReloadLibrary();
      onNotify('PDF attached');
    }
  };

  const handleImportBibFile = async () => {
    try {
      const added = await ChooseAndImportBibFile(currentRealFolderId);
      if (added > 0) {
        await onReloadLibrary();
        onNotify(`Imported ${added} entries from .bib`);
      }
    } catch (err: any) {
      onNotify(err?.toString() || 'Import failed');
    }
  };

  const handlePasteBibSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawBibInput.trim()) return;
    try {
      const added = await ImportBibTeXToLibrary(rawBibInput, currentRealFolderId);
      setShowBibModal(false);
      setRawBibInput('');
      await onReloadLibrary();
      onNotify(`Imported ${added} entries`);
    } catch (err: any) {
      onNotify(err?.toString() || 'Invalid BibTeX');
    }
  };

  const openZoteroImportModal = async () => {
    setShowZoteroImport(true);
    try {
      const cols = (await ListZoteroCollections()) as unknown as ZoteroCollection[];
      setZCols(cols || []);
    } catch {
      setZCols([]);
    }
  };

  const handleRunZoteroImport = async () => {
    setZImporting(true);
    try {
      const count = await ImportZoteroToLibrary(zColKey, currentRealFolderId);
      setShowZoteroImport(false);
      await onReloadLibrary();
      onNotify(`Imported ${count} items (+ PDFs & highlights) from Zotero`);
    } catch (err: any) {
      onNotify(err?.toString() || 'Zotero import failed');
    } finally {
      setZImporting(false);
    }
  };

  const copyText = (txt: string, mode: string) => {
    navigator.clipboard.writeText(txt);
    setCopiedMode(mode);
    setTimeout(() => setCopiedMode(''), 1400);
  };

  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDropFiles}
      className="h-full w-full relative bg-white overflow-hidden"
    >
      {/* Keep open PDF Reader Tabs mounted (hidden when inactive) so scroll position is preserved! */}
      {openTabIds.map((pid) => {
        const paper = paperById.get(pid);
        if (!paper) return null;
        const isVisible = activeTabId === pid;
        return (
          <div
            key={pid}
            className={isVisible ? 'h-full w-full' : 'hidden'}
          >
            <InAppPDFReader
              paper={paper}
              embedded
              active={isVisible}
              onPaperUpdated={onReloadLibrary}
              onClose={onClosePaperTab}
              paperIdForClose={pid}
            />
          </div>
        );
      })}

      {/* My Library Classic Zotero 2-Pane View (Dense Table + Right Inspector) */}
      <div className={activeTabId === '__library__' ? 'h-full w-full flex flex-col min-h-0' : 'hidden'}>
        {/* Compact Zotero Icon Toolbar */}
        <div className="h-10 px-3 border-b border-zinc-200 bg-[#f8f8f9] flex items-center justify-between gap-2 shrink-0 select-none">
          <div className="flex items-center gap-1 relative">
            <button
              onClick={handleCreateManualItem}
              className="h-7 px-2 rounded hover:bg-zinc-200/70 text-zinc-700 inline-flex items-center gap-1 text-xs cursor-pointer"
              title="New Item"
            >
              <FilePlus className="w-3.5 h-3.5" />
            </button>

            <div className="relative">
              <button
                onClick={() => setShowMagicWand(!showMagicWand)}
                className={`h-7 px-2 rounded inline-flex items-center gap-1 text-xs cursor-pointer transition ${
                  showMagicWand
                    ? 'bg-blue-600 text-white'
                    : 'hover:bg-zinc-200/70 text-zinc-700'
                }`}
                title="Add Item by Identifier (arXiv / DOI)"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span className="text-[11px] font-medium">DOI / arXiv</span>
              </button>

              {showMagicWand && (
                <form
                  onSubmit={handleFetchByIdentifier}
                  className="absolute left-0 top-9 z-40 w-80 bg-white rounded-lg shadow-xl border border-zinc-200 p-3 space-y-2"
                >
                  <div className="text-[11px] font-medium text-zinc-700">
                    Enter arXiv ID / URL (auto-downloads PDF) or DOI
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="2402.12345 or 10.18653/..."
                      className="flex-1 h-8 px-2.5 text-xs font-mono border border-zinc-300 rounded focus:outline-none focus:border-blue-600"
                      autoFocus
                    />
                    <button
                      type="submit"
                      disabled={fetchingId || !identifier.trim()}
                      className="h-8 px-3 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded cursor-pointer disabled:opacity-50"
                    >
                      {fetchingId ? '...' : 'Add'}
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div className="w-px h-4 bg-zinc-300/80 mx-1" />

            <button
              onClick={handleImportBibFile}
              className="h-7 px-2 rounded hover:bg-zinc-200/70 text-zinc-700 inline-flex items-center gap-1 text-[11px] cursor-pointer"
              title="Import .bib file"
            >
              <Upload className="w-3.5 h-3.5" />
              .bib
            </button>
            <button
              onClick={() => setShowBibModal(true)}
              className="h-7 px-2 rounded hover:bg-zinc-200/70 text-zinc-700 text-[11px] cursor-pointer"
              title="Paste raw BibTeX"
            >
              Paste BibTeX
            </button>
            {zoteroStatus?.connected && (
              <button
                onClick={openZoteroImportModal}
                className="h-7 px-2 rounded hover:bg-zinc-200/70 text-zinc-700 inline-flex items-center gap-1 text-[11px] cursor-pointer"
                title="Import from Zotero (copies PDFs & highlights)"
              >
                <Database className="w-3.5 h-3.5 text-zinc-500" />
                Import Zotero
              </button>
            )}
            <button
              onClick={async () => setExportBibModal(await ExportLibraryBibTeX(currentRealFolderId))}
              className="h-7 px-2 rounded hover:bg-zinc-200/70 text-zinc-700 inline-flex items-center gap-1 text-[11px] cursor-pointer"
              title="Export current view as BibTeX"
            >
              <Download className="w-3.5 h-3.5" />
              Export .bib
            </button>
          </div>

          {/* Right Search Input (Zotero style) */}
          <div className="relative w-64">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="All Fields & Tags"
              className="w-full h-7 pl-8 pr-6 text-xs bg-white border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Center Table + Right Inspector Split */}
        <div className="flex-1 flex min-h-0">
          {/* Center: High-Density Striped Zotero Table */}
          <PaperTable
            resetKey={`${selectedFolder}\0${selectedTag}\0${deferredSearch}\0${sortKey}\0${sortAsc}`}
            papers={filteredAndSorted}
            selectedPaperId={selectedPaperId}
            onSelect={setSelectedPaperId}
            onOpen={onOpenPaperTab}
            sortKey={sortKey}
            sortAsc={sortAsc}
            toggleSort={toggleSort}
          />

          {/* Right Pane: Zotero 7 Accordion Inspector */}
          <aside className="w-80 shrink-0 border-l border-zinc-200 bg-[#f7f7f8] flex flex-col min-h-0 select-text">
            {!selectedPaper || !editDraft ? (
              <div className="flex-1 flex items-center justify-center text-xs text-zinc-400 select-none">
                {filteredAndSorted.length} items in this view
              </div>
            ) : (
              <>
                {/* Top Title Header */}
                <div className="px-3.5 py-3 border-b border-zinc-200 bg-white shrink-0 space-y-2">
                  <h3 className="text-[13px] font-semibold text-zinc-950 leading-snug">
                    {selectedPaper.title}
                  </h3>
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => copyText(`\\cite{${selectedPaper.citeKey}}`, 'cite')}
                        className="h-6 px-2 rounded text-[11px] font-mono text-zinc-600 bg-zinc-100 hover:bg-zinc-200/80 inline-flex items-center gap-1 cursor-pointer"
                        title="Copy \cite{...}"
                      >
                        {copiedMode === 'cite' ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        \cite
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteSelected(selectedPaper)}
                      className="h-6 px-1.5 rounded text-zinc-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Delete item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Collapsible Zotero 7 Sections */}
                <div className="flex-1 overflow-y-auto divide-y divide-zinc-200/90 text-xs">
                  {/* 1. Info Section */}
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleSection('info')}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between hover:bg-zinc-200/40 transition cursor-pointer select-none"
                    >
                      <span className="inline-flex items-center gap-2 font-medium text-zinc-800">
                        <Info className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        Info
                      </span>
                      {openSections.info ? (
                        <ChevronUp className="w-3.5 h-3.5 text-zinc-400" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
                      )}
                    </button>
                    {openSections.info && (
                      <div className="px-3 pb-3 pt-0.5 space-y-1 text-[11.5px]">
                        {/* Zotero 7 Two-Column Key-Value Inspector Table */}
                        <div className="grid grid-cols-[78px_1fr] items-center gap-x-2.5 gap-y-1">
                          <span className="text-right text-zinc-500 select-none">Item Type</span>
                          <select
                            value={editDraft.itemType || 'article'}
                            onChange={(e) => {
                              setEditDraft({ ...editDraft, itemType: e.target.value });
                              setDirtyInfo(true);
                            }}
                            className="w-full h-6 px-1.5 text-[11.5px] text-zinc-900 bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-zinc-200 focus:border-blue-500 rounded focus:outline-none"
                          >
                            <option value="article">Journal Article</option>
                            <option value="inproceedings">Conference Paper</option>
                            <option value="misc">Preprint / arXiv</option>
                            <option value="book">Book</option>
                          </select>

                          <span className="text-right text-zinc-500 self-start pt-1 select-none">Title</span>
                          <textarea
                            rows={2}
                            value={editDraft.title}
                            onChange={(e) => {
                              setEditDraft({ ...editDraft, title: e.target.value });
                              setDirtyInfo(true);
                            }}
                            className="w-full px-1.5 py-0.5 text-[11.5px] font-medium leading-snug text-zinc-950 bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-zinc-200 focus:border-blue-500 rounded focus:outline-none resize-y"
                          />

                          {/* Individual Author rows (Zotero 7 style) */}
                          {(editDraft.authors
                            ? editDraft.authors
                                .split(',')
                                .map((a) => a.trim())
                                .filter(Boolean)
                            : ['']
                          ).map((author, idx, arr) => (
                            <React.Fragment key={`author-${idx}`}>
                              <span className="text-right text-zinc-500 select-none">Author</span>
                              <input
                                value={author}
                                onChange={(e) => {
                                  const next = [...arr];
                                  next[idx] = e.target.value;
                                  setEditDraft({
                                    ...editDraft,
                                    authors: next.map((s) => s.trim()).filter(Boolean).join(', '),
                                  });
                                  setDirtyInfo(true);
                                }}
                                placeholder="Author name"
                                className="w-full h-6 px-1.5 text-[11.5px] text-zinc-900 bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-zinc-200 focus:border-blue-500 rounded focus:outline-none"
                              />
                            </React.Fragment>
                          ))}

                          <span className="text-right text-zinc-500 select-none">Publication</span>
                          <input
                            value={editDraft.venue || ''}
                            onChange={(e) => {
                              setEditDraft({ ...editDraft, venue: e.target.value });
                              setDirtyInfo(true);
                            }}
                            placeholder="—"
                            className="w-full h-6 px-1.5 text-[11.5px] text-zinc-900 bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-zinc-200 focus:border-blue-500 rounded focus:outline-none placeholder:text-zinc-300"
                          />

                          <span className="text-right text-zinc-500 select-none">Date</span>
                          <input
                            value={editDraft.year || ''}
                            onChange={(e) => {
                              setEditDraft({ ...editDraft, year: e.target.value });
                              setDirtyInfo(true);
                            }}
                            placeholder="—"
                            className="w-full h-6 px-1.5 text-[11.5px] text-zinc-900 bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-zinc-200 focus:border-blue-500 rounded focus:outline-none placeholder:text-zinc-300"
                          />

                          <span className="text-right text-zinc-500 select-none">Volume</span>
                          <input
                            value={editDraft.volume || ''}
                            onChange={(e) => {
                              setEditDraft({ ...editDraft, volume: e.target.value });
                              setDirtyInfo(true);
                            }}
                            placeholder="—"
                            className="w-full h-6 px-1.5 text-[11.5px] text-zinc-900 bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-zinc-200 focus:border-blue-500 rounded focus:outline-none placeholder:text-zinc-300"
                          />

                          <span className="text-right text-zinc-500 select-none">Pages</span>
                          <input
                            value={editDraft.pages || ''}
                            onChange={(e) => {
                              setEditDraft({ ...editDraft, pages: e.target.value });
                              setDirtyInfo(true);
                            }}
                            placeholder="—"
                            className="w-full h-6 px-1.5 text-[11.5px] text-zinc-900 bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-zinc-200 focus:border-blue-500 rounded focus:outline-none placeholder:text-zinc-300"
                          />

                          <span className="text-right text-zinc-500 select-none">DOI</span>
                          <input
                            value={editDraft.doi || ''}
                            onChange={(e) => {
                              setEditDraft({ ...editDraft, doi: e.target.value });
                              setDirtyInfo(true);
                            }}
                            placeholder="—"
                            className="w-full h-6 px-1.5 text-[11px] font-mono text-zinc-800 bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-zinc-200 focus:border-blue-500 rounded focus:outline-none placeholder:text-zinc-300"
                          />

                          <span className="text-right text-zinc-500 select-none">Citation Key</span>
                          <input
                            value={editDraft.citeKey}
                            onChange={(e) => {
                              setEditDraft({ ...editDraft, citeKey: e.target.value });
                              setDirtyInfo(true);
                            }}
                            className="w-full h-6 px-1.5 text-[11px] font-mono text-zinc-800 bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-zinc-200 focus:border-blue-500 rounded focus:outline-none"
                          />

                          <span className="text-right text-zinc-500 select-none">URL</span>
                          <input
                            value={editDraft.url || ''}
                            onChange={(e) => {
                              setEditDraft({ ...editDraft, url: e.target.value });
                              setDirtyInfo(true);
                            }}
                            placeholder="—"
                            className="w-full h-6 px-1.5 text-[11px] text-zinc-800 bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-zinc-200 focus:border-blue-500 rounded focus:outline-none placeholder:text-zinc-300"
                          />

                          <span className="text-right text-zinc-500 select-none">arXiv ID</span>
                          <input
                            value={editDraft.arxivId || ''}
                            onChange={(e) => {
                              setEditDraft({ ...editDraft, arxivId: e.target.value });
                              setDirtyInfo(true);
                            }}
                            placeholder="—"
                            className="w-full h-6 px-1.5 text-[11px] font-mono text-zinc-800 bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-zinc-200 focus:border-blue-500 rounded focus:outline-none placeholder:text-zinc-300"
                          />

                          {selectedPaper.addedAt && (
                            <>
                              <span className="text-right text-zinc-500 select-none">Added</span>
                              <span className="px-1.5 text-[11px] text-zinc-500 font-mono truncate">
                                {selectedPaper.addedAt.slice(0, 10)}
                              </span>
                            </>
                          )}
                        </div>

                        {dirtyInfo && (
                          <div className="pt-1.5">
                            <button
                              type="button"
                              onClick={handleSaveInspector}
                              className="w-full h-7 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md cursor-pointer"
                            >
                              Save Info
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 2. Abstract / Summary Section */}
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleSection('abstract')}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-zinc-200/40 transition cursor-pointer select-none"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0 flex-1">
                        <AlignLeft className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                        <span className="font-medium text-zinc-800 shrink-0">Abstract</span>
                        {!openSections.abstract && editDraft.summary && (
                          <span className="text-[11px] text-zinc-500 truncate">
                            {editDraft.summary}
                          </span>
                        )}
                      </span>
                      {openSections.abstract ? (
                        <ChevronUp className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      )}
                    </button>
                    {openSections.abstract && (
                      <div className="px-3.5 pb-3 pt-0.5 space-y-2">
                        <textarea
                          rows={4}
                          value={editDraft.summary || ''}
                          onChange={(e) => {
                            setEditDraft({ ...editDraft, summary: e.target.value });
                            setDirtyInfo(true);
                          }}
                          placeholder="Abstract or core idea summary..."
                          className="w-full px-2 py-1.5 text-xs leading-relaxed bg-white border border-zinc-200 rounded focus:outline-none focus:border-blue-600 resize-y"
                        />
                        {dirtyInfo && (
                          <button
                            type="button"
                            onClick={handleSaveInspector}
                            className="w-full h-7 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md cursor-pointer"
                          >
                            Save Abstract
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 3. Attachment Section (with Live Page-1 PDF Preview!) */}
                  <div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between hover:bg-zinc-200/40 transition select-none">
                      <button
                        type="button"
                        onClick={() => toggleSection('attachment')}
                        className="flex-1 flex items-center gap-2 text-left cursor-pointer"
                      >
                        <Paperclip className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="font-medium text-zinc-800">
                          {selectedPaper.pdfFile ? '1 Attachment' : '0 Attachments'}
                        </span>
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleAttachPDF(selectedPaper.id)}
                          className="p-0.5 rounded text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 cursor-pointer"
                          title={selectedPaper.pdfFile ? 'Replace PDF' : 'Attach local PDF'}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleSection('attachment')}
                          className="p-0.5 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                        >
                          {openSections.attachment ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {openSections.attachment && (
                      <div className="px-3.5 pb-3 space-y-2">
                        {selectedPaper.pdfFile ? (
                          <>
                            <PDFThumbnail
                              pdfFile={selectedPaper.pdfFile}
                              onClick={() => onOpenPaperTab(selectedPaper.id)}
                            />
                            <button
                              type="button"
                              onClick={() => onOpenPaperTab(selectedPaper.id)}
                              className="w-full flex items-center gap-2 px-1.5 py-1 rounded hover:bg-zinc-200/60 transition cursor-pointer text-left"
                            >
                              <FileText className="w-3.5 h-3.5 text-red-600 shrink-0" />
                              <span className="text-[12px] font-medium text-zinc-800 truncate">
                                Full Text PDF
                              </span>
                            </button>
                          </>
                        ) : (
                          <div className="p-2.5 rounded-md bg-white border border-zinc-200/90 space-y-2">
                            <p className="text-[11px] text-zinc-500">
                              No local PDF attached yet.
                            </p>
                            <div className="flex items-center gap-1.5">
                              {selectedPaper.zoteroKey && (
                                <button
                                  type="button"
                                  disabled={fetchingWebDAV}
                                  onClick={() => handleFetchPDFFromZotero(selectedPaper.id)}
                                  className="flex-1 h-7.5 px-2 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50"
                                >
                                  <CloudDownload className="w-3.5 h-3.5 shrink-0" />
                                  {fetchingWebDAV ? 'Fetching...' : 'Fetch WebDAV'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleAttachPDF(selectedPaper.id)}
                                className="flex-1 h-7.5 px-2 text-[11px] font-medium text-zinc-700 bg-zinc-50 hover:bg-zinc-100 border border-zinc-200 rounded-md whitespace-nowrap cursor-pointer"
                              >
                                + Attach PDF
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 4. Notes Section */}
                  <div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between hover:bg-zinc-200/40 transition select-none">
                      <button
                        type="button"
                        onClick={() => toggleSection('notes')}
                        className="flex-1 flex items-center gap-2 text-left cursor-pointer"
                      >
                        <StickyNote className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span className="font-medium text-zinc-800">
                          {selectedHighlights.length}{' '}
                          {selectedHighlights.length === 1 ? 'Note' : 'Notes'}
                        </span>
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenPaperTab(selectedPaper.id)}
                          className="p-0.5 rounded text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 cursor-pointer"
                          title="Open PDF to highlight & add notes"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleSection('notes')}
                          className="p-0.5 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                        >
                          {openSections.notes ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    {openSections.notes && (
                      <div className="px-3.5 pb-3 space-y-2">
                        {selectedHighlights.length === 0 ? (
                          <p className="text-[11px] text-zinc-400">
                            Open the PDF to highlight passages and take notes.
                          </p>
                        ) : (
                          selectedHighlights.map((h) => (
                            <div
                              key={h.id}
                              onClick={() => onOpenPaperTab(selectedPaper.id)}
                              className="p-2 rounded bg-white border border-zinc-200 space-y-1 cursor-pointer hover:border-blue-400"
                            >
                              <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                                <span>{h.kind}</span>
                                <span>p.{h.page}</span>
                              </div>
                              {h.comment && (
                                <p className="text-xs font-medium text-zinc-900">{h.comment}</p>
                              )}
                              <p className="text-[11px] text-zinc-600 line-clamp-3 italic">
                                “{h.text}”
                              </p>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>

                  {/* 5. Libraries and Collections Section */}
                  <div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between hover:bg-zinc-200/40 transition select-none">
                      <button
                        type="button"
                        onClick={() => toggleSection('collections')}
                        className="flex-1 flex items-center gap-2 text-left cursor-pointer"
                      >
                        <Library className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                        <span className="font-medium text-zinc-800">
                          Libraries and Collections
                        </span>
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setOpenSections((prev) => ({ ...prev, collections: true }));
                            setPickingFolder(!pickingFolder);
                          }}
                          className="p-0.5 rounded text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 cursor-pointer"
                          title="Assign collection folder"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleSection('collections')}
                          className="p-0.5 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                        >
                          {openSections.collections ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    {openSections.collections && (
                      <div className="px-3.5 pb-3 space-y-1.5">
                        <div className="space-y-1 text-[12px]">
                          <div className="flex items-center gap-1.5 font-semibold text-zinc-900">
                            <Library className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                            <span>My Library</span>
                          </div>
                          {getFolderBreadcrumb(selectedPaper.folderId).map((name, i, arr) => (
                            <div
                              key={`${name}-${i}`}
                              style={{ paddingLeft: `${(i + 1) * 14}px` }}
                              className={`flex items-center gap-1.5 ${
                                i === arr.length - 1
                                  ? 'text-zinc-900 font-medium'
                                  : 'text-zinc-500'
                              }`}
                            >
                              <Folder
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  i === arr.length - 1 ? 'text-blue-600' : 'text-zinc-400'
                                }`}
                              />
                              <span className="truncate">{name}</span>
                            </div>
                          ))}
                        </div>
                        {pickingFolder && (
                          <select
                            value={editDraft.folderId || ''}
                            onChange={(e) => handleQuickChangeFolder(e.target.value)}
                            className="w-full h-7.5 px-2 text-xs bg-white border border-blue-500 rounded-md mt-1 focus:outline-none"
                            autoFocus
                          >
                            <option value="">My Library (Root)</option>
                            {index.folders.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 6. Tags Section */}
                  <div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between hover:bg-zinc-200/40 transition select-none">
                      <button
                        type="button"
                        onClick={() => toggleSection('tags')}
                        className="flex-1 flex items-center gap-2 text-left cursor-pointer"
                      >
                        <Tag className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        <span className="font-medium text-zinc-800">
                          {(editDraft.tags || []).length}{' '}
                          {(editDraft.tags || []).length === 1 ? 'Tag' : 'Tags'}
                        </span>
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setOpenSections((prev) => ({ ...prev, tags: true }));
                            setAddingTag(true);
                          }}
                          className="p-0.5 rounded text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 cursor-pointer"
                          title="Add tag"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleSection('tags')}
                          className="p-0.5 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                        >
                          {openSections.tags ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    {openSections.tags && (
                      <div className="px-3.5 pb-3 space-y-2">
                        {(editDraft.tags || []).length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {(editDraft.tags || []).map((t) => (
                              <span
                                key={t}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-zinc-200 text-[11px] text-zinc-700"
                              >
                                {t}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveInspectorTag(t)}
                                  className="text-zinc-400 hover:text-red-600 cursor-pointer"
                                >
                                  <X className="w-2.5 h-2.5" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                        {addingTag && (
                          <form onSubmit={handleAddInspectorTag} className="flex items-center gap-1">
                            <input
                              value={newTagInput}
                              onChange={(e) => setNewTagInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  setAddingTag(false);
                                  setNewTagInput('');
                                }
                              }}
                              placeholder="New tag..."
                              className="flex-1 h-7 px-2 text-xs bg-white border border-blue-500 rounded focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="submit"
                              className="h-7 px-2 text-[11px] font-medium bg-blue-600 text-white rounded cursor-pointer"
                            >
                              Add
                            </button>
                          </form>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 7. BibTeX Section */}
                  <div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between hover:bg-zinc-200/40 transition select-none">
                      <button
                        type="button"
                        onClick={() => toggleSection('bibtex')}
                        className="flex-1 flex items-center gap-2 text-left cursor-pointer"
                      >
                        <Code2 className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                        <span className="font-medium text-zinc-800">BibTeX</span>
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => copyText(selectedBibTeX, 'bib')}
                          className="p-0.5 rounded text-zinc-500 hover:text-emerald-600 hover:bg-zinc-200/70 cursor-pointer"
                          title="Copy BibTeX"
                        >
                          {copiedMode === 'bib' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleSection('bibtex')}
                          className="p-0.5 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                        >
                          {openSections.bibtex ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    {openSections.bibtex && (
                      <div className="px-3.5 pb-3">
                        <pre className="p-2.5 rounded bg-zinc-950 text-zinc-100 text-[10.5px] font-mono overflow-x-auto leading-relaxed">
                          {selectedBibTeX}
                        </pre>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </aside>
        </div>
      </div>

      {/* Paste BibTeX Modal */}
      {showBibModal && (
        <div
          onMouseDown={backdropMouseDown(() => setShowBibModal(false))}
          className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center z-50 p-4"
        >
          <form
            onSubmit={handlePasteBibSubmit}
            className="bg-white rounded-xl shadow-2xl border border-zinc-200 w-full max-w-xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-zinc-100 bg-zinc-50/70 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">Import BibTeX</h3>
              <button
                type="button"
                onClick={() => setShowBibModal(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5">
              <textarea
                rows={10}
                value={rawBibInput}
                onChange={(e) => setRawBibInput(e.target.value)}
                placeholder="@inproceedings{smith2026rag, ...}"
                className="w-full p-3 text-xs font-mono border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                autoFocus
                required
              />
            </div>
            <div className="px-5 py-3 bg-zinc-50 border-t border-zinc-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBibModal(false)}
                className="px-3 py-1.5 text-xs text-zinc-600 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md cursor-pointer"
              >
                Import
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Export BibTeX Modal */}
      {exportBibModal !== null && (
        <div
          onMouseDown={backdropMouseDown(() => setExportBibModal(null))}
          className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center z-50 p-4"
        >
          <div className="bg-white rounded-xl shadow-2xl border border-zinc-200 w-full max-w-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-100 bg-zinc-50/70 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">BibTeX Export</h3>
              <button
                onClick={() => setExportBibModal(null)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5">
              <pre className="p-3.5 rounded-md bg-zinc-950 text-zinc-100 text-xs font-mono overflow-x-auto max-h-[55vh] leading-relaxed">
                {exportBibModal || '% No entries to export.'}
              </pre>
            </div>
            <div className="px-5 py-3 bg-zinc-50 border-t border-zinc-100 flex justify-end gap-2">
              <button
                onClick={() => setExportBibModal(null)}
                className="px-3 py-1.5 text-xs text-zinc-600 rounded-md cursor-pointer"
              >
                Close
              </button>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(exportBibModal);
                  onNotify('Copied BibTeX');
                }}
                className="px-4 py-1.5 text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 rounded-md cursor-pointer"
              >
                Copy All BibTeX
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import from Zotero Modal */}
      {showZoteroImport && (
        <div
          onMouseDown={backdropMouseDown(() => setShowZoteroImport(false))}
          className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center z-50 p-4"
        >
          <div className="bg-white rounded-xl shadow-2xl border border-zinc-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-100 bg-zinc-50/70 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">Import from Zotero</h3>
              <button
                onClick={() => setShowZoteroImport(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-zinc-600 leading-relaxed">
                Copies metadata, <strong>local PDF files</strong>, and highlights from Zotero into Shoko Library.
              </p>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Zotero Collection</label>
                <select
                  value={zColKey}
                  onChange={(e) => setZColKey(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-zinc-300 rounded-md"
                >
                  <option value="">Recent Top Items (up to 200)</option>
                  {zCols.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.fullPath || c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="px-5 py-3 bg-zinc-50 border-t border-zinc-100 flex justify-end gap-2">
              <button
                onClick={() => setShowZoteroImport(false)}
                className="px-3 py-1.5 text-xs text-zinc-600 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled={zImporting}
                onClick={handleRunZoteroImport}
                className="px-4 py-1.5 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md cursor-pointer disabled:opacity-50"
              >
                {zImporting ? 'Copying PDFs...' : 'Import to Shoko'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
