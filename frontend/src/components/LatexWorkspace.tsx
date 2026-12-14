import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Save,
  BookOpen,
  Table,
  Image as ImageIcon,
  Sigma,
  Bold,
  Italic,
  List,
  FileText,
  Folder,
  FolderPlus,
  FilePlus,
  Upload,
  RefreshCw,
  ZoomIn,
  ZoomOut,
  Maximize2,
  FolderOpen,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Search,
  X,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Trash2,
  PanelLeft,
  Columns2,
  Code2,
  FileOutput,
  ScrollText,
  History,
  RotateCcw,
} from 'lucide-react';
import { LatexCompileResult, LatexDoc, LatexFileNode, LatexVersion, LibraryPaper } from '../types';
import {
  ChooseAndUploadLatexAsset,
  CompileLatexDoc,
  CreateLatexNode,
  CreateLatexVersion,
  DeleteLatexNode,
  DeleteLatexVersion,
  ListLatexFiles,
  ListLatexVersions,
  PreviewLatexVersionFile,
  ReadLatexFile,
  RestoreLatexVersion,
  RevealLatexDocInFinder,
  SyncLibraryBibToLatexDoc,
  WriteLatexFile,
} from '../../wailsjs/go/main/App';
import { pdfjsLib } from '../utils/pdfLoader';
import { backdropMouseDown, useEscapeDismiss } from '../hooks/useEscapeDismiss';
import { useConfirm } from './ConfirmProvider';

interface Props {
  doc: LatexDoc;
  libraryPapers: LibraryPaper[];
  engineName: string;
  historyTrigger?: number;
  onNotify: (msg: string) => void;
}

interface OutlineItem {
  level: number; // 0=section, 1=subsection, 2=subsubsection, 3=paragraph
  title: string;
  line: number; // 1-based
  endLine: number;
  numberLabel?: string;
  children: OutlineItem[];
}

const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg'];
function isImagePath(p: string) {
  const lower = p.toLowerCase();
  return IMAGE_EXTS.some((ext) => lower.endsWith(ext));
}

function extractBalancedBrace(str: string, openIdx: number): string {
  let depth = 0;
  let start = -1;
  for (let i = openIdx; i < str.length; i++) {
    const ch = str[i];
    if (ch === '\\') {
      i++; // skip escaped char
      continue;
    }
    if (ch === '{') {
      if (depth === 0) start = i + 1;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0 && start !== -1) {
        return str.slice(start, i);
      }
    }
  }
  return start !== -1 ? str.slice(start) : '';
}

function cleanLatexTitle(raw: string): string {
  let s = raw.trim();
  // Unwrap nested formatting macros like \textbf{...}, \emph{...}, \textit{...}, \texttt{...}
  for (let pass = 0; pass < 3; pass++) {
    s = s.replace(/\\(?:textbf|textit|emph|texttt|underline|textsc|textrm|textsf)\{([^{}]*)\}/g, '$1');
  }
  s = s.replace(/\\label\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim();
  return s || 'Untitled';
}

function parseOutlineTree(src: string): { tree: OutlineItem[]; total: number } {
  const flat: OutlineItem[] = [];
  const lines = src.split('\n');
  const re = /^\s*\\(section|subsection|subsubsection|paragraph)(\*?)\s*(?:\[[^\]]*\])?\s*\{/;

  let secNum = 0;
  let subNum = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(re);
    if (!m) continue;
    const cmd = m[1];
    const starred = m[2] === '*';
    const braceIdx = lines[i].indexOf('{', m[0].length - 1);
    const rawTitle = extractBalancedBrace(lines[i], braceIdx);
    const title = cleanLatexTitle(rawTitle);
    const level =
      cmd === 'section' ? 0 : cmd === 'subsection' ? 1 : cmd === 'subsubsection' ? 2 : 3;

    let numberLabel: string | undefined;
    if (!starred) {
      if (level === 0) {
        secNum++;
        subNum = 0;
        numberLabel = `${secNum}`;
      } else if (level === 1 && secNum > 0) {
        subNum++;
        numberLabel = `${secNum}.${subNum}`;
      }
    }

    flat.push({
      level,
      title,
      line: i + 1,
      endLine: lines.length + 1,
      numberLabel,
      children: [],
    });
  }

  // Compute endLine for active-line highlighting
  for (let i = 0; i < flat.length; i++) {
    flat[i].endLine = i < flat.length - 1 ? flat[i + 1].line : lines.length + 1;
  }

  // Build hierarchical tree so a \paragraph directly under a \section nests cleanly 1 level in
  const roots: OutlineItem[] = [];
  const stack: OutlineItem[] = [];
  for (const item of flat) {
    while (stack.length > 0 && stack[stack.length - 1].level >= item.level) {
      stack.pop();
    }
    if (stack.length === 0) {
      roots.push(item);
    } else {
      stack[stack.length - 1].children.push(item);
    }
    stack.push(item);
  }
  return { tree: roots, total: flat.length };
}

/** Lightweight Overleaf-style LaTeX syntax highlighter with per-line numbers that stay locked during auto word-wrap */
function highlightLatexHTML(src: string, activeLine: number): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  return src
    .split('\n')
    .map((line, idx) => {
      let codePart = line;
      let commentPart = '';
      for (let i = 0; i < line.length; i++) {
        if (line[i] === '%' && (i === 0 || line[i - 1] !== '\\')) {
          codePart = line.slice(0, i);
          commentPart = line.slice(i);
          break;
        }
      }

      let html = esc(codePart)
        .replace(/(\$[^$]+\$)/g, '<span class="text-teal-700">$1</span>')
        .replace(
          /(\\(?:begin|end))(\{[^}]*\})/g,
          '<span class="text-blue-700 font-medium">$1</span><span class="text-emerald-700">$2</span>'
        )
        .replace(/(\\[a-zA-Z@]+\*?)/g, '<span class="text-blue-700">$1</span>');

      if (commentPart) {
        html += `<span class="text-zinc-400 italic">${esc(commentPart)}</span>`;
      }
      const lineNo = idx + 1;
      const isAct = lineNo === activeLine;
      return `<div class="relative min-h-[20px]"><span class="absolute -left-[3.35rem] top-0 w-9 text-right text-[11.5px] select-none ${
        isAct ? 'text-zinc-900 font-semibold' : 'text-zinc-400'
      }">${lineNo}</span>${html || '&nbsp;'}</div>`;
    })
    .join('');
}

/** Find the best matching 1-based line number in LaTeX source for a clicked PDF text phrase */
function findMatchingLatexLine(src: string, phrase: string): number | null {
  const cleanTokens = (s: string) =>
    s
      .replace(/\\[a-zA-Z@]+\*?(?:\[[^\]]*\])?/g, ' ')
      .replace(/[{}%$\\~^_]/g, ' ')
      .toLowerCase()
      .replace(/[^a-z0-9\u00c0-\u024f\u1e00-\u1eff]+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter((w) => w.length >= 2);

  const queryTokens = cleanTokens(phrase);
  if (queryTokens.length === 0) return null;

  const lines = src.split('\n');
  const queryJoined = queryTokens.join(' ');

  // Pass 1: exact normalized substring match on a single line
  for (let i = 0; i < lines.length; i++) {
    const lineJoined = cleanTokens(lines[i]).join(' ');
    if (lineJoined && lineJoined.includes(queryJoined)) {
      return i + 1;
    }
  }

  // Pass 2: best token overlap score across lines (handles line wraps & inline commands)
  let bestLine = -1;
  let bestScore = 0;
  const querySet = new Set(queryTokens);
  for (let i = 0; i < lines.length; i++) {
    const lt = cleanTokens(lines[i]);
    if (lt.length === 0) continue;
    let hits = 0;
    for (const w of lt) {
      if (querySet.has(w)) hits++;
    }
    // Also check combined with next line in case phrase wrapped across a newline
    if (i + 1 < lines.length) {
      const nextT = cleanTokens(lines[i + 1]);
      for (const w of nextT) {
        if (querySet.has(w)) hits += 0.5;
      }
    }
    if (hits > bestScore) {
      bestScore = hits;
      bestLine = i + 1;
    }
  }
  return bestScore >= 1 ? bestLine : null;
}

const CompiledPDFPage: React.FC<{
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNum: number;
  scale: number;
  registerEl: (page: number, el: HTMLDivElement | null) => void;
  onJumpToCode: (clickedPhrase: string) => void;
}> = React.memo(({ pdfDoc, pageNum, scale, registerEl, onJumpToCode }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const [dims, setDims] = useState({ w: 595, h: 842 });

  useEffect(() => {
    registerEl(pageNum, containerRef.current);
    return () => registerEl(pageNum, null);
  }, [pageNum, registerEl]);

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;
    let textLayerInstance: pdfjsLib.TextLayer | null = null;

    pdfDoc.getPage(pageNum).then(async (page) => {
      if (cancelled) return;
      const viewport = page.getViewport({ scale });
      setDims({ w: Math.round(viewport.width), h: Math.round(viewport.height) });
      const canvas = canvasRef.current;
      const textDiv = textLayerRef.current;
      if (!canvas || !textDiv) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderTask = page.render({
        canvasContext: ctx,
        canvas,
        viewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      });
      try {
        await renderTask.promise;
      } catch {
        return;
      }
      if (cancelled) return;

      textDiv.innerHTML = '';
      textDiv.style.setProperty('--total-scale-factor', String(viewport.scale));
      textDiv.style.setProperty('--scale-factor', String(viewport.scale));
      textDiv.style.setProperty('--scale-round-x', '1px');
      textDiv.style.setProperty('--scale-round-y', '1px');
      const textContent = await page.getTextContent();
      if (cancelled) return;
      textLayerInstance = new pdfjsLib.TextLayer({
        textContentSource: textContent,
        container: textDiv,
        viewport,
      });
      try {
        await textLayerInstance.render();
        if (!cancelled) {
          const endOfContent = document.createElement('div');
          endOfContent.className = 'endOfContent';
          textDiv.appendChild(endOfContent);
        }
      } catch {}
    });

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {}
      try {
        textLayerInstance?.cancel();
      } catch {}
    };
  }, [pdfDoc, pageNum, scale]);

  const handleTextClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const sel = window.getSelection();
    // If the user dragged to select text, let them copy it without jumping
    if (sel && !sel.isCollapsed) return;
    const target = e.target as HTMLElement;
    if (!target || target === textLayerRef.current) return;

    // Collect clicked span + immediate neighbors for an accurate multi-word search phrase
    const parts: string[] = [];
    const prev = target.previousElementSibling?.textContent?.trim();
    const cur = target.textContent?.trim();
    const next = target.nextElementSibling?.textContent?.trim();
    if (prev && prev.length < 40) parts.push(prev);
    if (cur) parts.push(cur);
    if (next && next.length < 40) parts.push(next);
    const phrase = parts.join(' ').trim();
    if (phrase) onJumpToCode(phrase);
  };

  return (
    <div
      ref={containerRef}
      style={{ width: dims.w, height: dims.h }}
      className="relative mx-auto bg-white shadow-sm border border-zinc-200/90 select-text"
    >
      <canvas ref={canvasRef} className="block pointer-events-none" />
      <div
        ref={textLayerRef}
        onMouseDown={() => {
          textLayerRef.current?.classList.add('selecting');
          const onUp = () => {
            textLayerRef.current?.classList.remove('selecting');
            window.removeEventListener('mouseup', onUp);
          };
          window.addEventListener('mouseup', onUp);
        }}
        onClick={handleTextClick}
        title="Click text to jump to LaTeX source · Drag to select & copy"
        className="textLayer latex-pdf-textlayer z-20"
      />
    </div>
  );
});

export const LatexWorkspace: React.FC<Props> = ({
  doc,
  libraryPapers,
  engineName,
  historyTrigger,
  onNotify,
}) => {
  const confirm = useConfirm();

  // Layout controls (Overleaf style)
  const [showSidebar, setShowSidebar] = useState(true);
  const [layoutMode, setLayoutMode] = useState<'split' | 'editor' | 'pdf'>('split');
  const [splitPct, setSplitPct] = useState(50);
  const draggingSplitRef = useRef(false);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  // File tree & open tabs
  const [files, setFiles] = useState<LatexFileNode[]>([]);
  const [collapsedDirs, setCollapsedDirs] = useState<Record<string, boolean>>({});
  const [collapsedOutline, setCollapsedOutline] = useState<Record<number, boolean>>({});
  const [openTabs, setOpenTabs] = useState<string[]>([doc.mainFile || 'main.tex']);
  const [activeFile, setActiveFile] = useState<string>(doc.mainFile || 'main.tex');
  const [creatingKind, setCreatingKind] = useState<'file' | 'dir' | null>(null);
  const [newNodePath, setNewNodePath] = useState('');
  const [syncingBib, setSyncingBib] = useState(false);

  // Editor state
  const [content, setContent] = useState('');
  const [savedContent, setSavedContent] = useState('');
  const [loadingFile, setLoadingFile] = useState(false);
  const [activeLine, setActiveLine] = useState(1);

  // Find bar
  const [showFind, setShowFind] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  useEscapeDismiss(showFind, () => setShowFind(false));

  // Compile & PDF Preview state
  const [compiling, setCompiling] = useState(false);
  const [compileResult, setCompileResult] = useState<LatexCompileResult | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [pdfVersion, setPdfVersion] = useState(0);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pdfScale, setPdfScale] = useState(1.0);
  const [zoomMode, setZoomMode] = useState<'page-width' | 'custom'>('page-width');

  // Citation picker popover
  const [showCitePicker, setShowCitePicker] = useState(false);
  const [citeQuery, setCiteQuery] = useState('');
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  useEscapeDismiss(showCitePicker, () => setShowCitePicker(false));

  // History & Versions modal
  const [showHistory, setShowHistory] = useState(false);
  const [versions, setVersions] = useState<LatexVersion[]>([]);
  const [selectedVerId, setSelectedVerId] = useState<string>('');
  const [previewVerFile, setPreviewVerFile] = useState<string>('main.tex');
  const [previewVerContent, setPreviewVerContent] = useState<string>('');
  const [verLabel, setVerLabel] = useState('');
  const [verNote, setVerNote] = useState('');
  const [savingVer, setSavingVer] = useState(false);
  const [restoringVer, setRestoringVer] = useState(false);
  useEscapeDismiss(showHistory, () => setShowHistory(false));

  const loadVersions = async () => {
    try {
      const list = (await ListLatexVersions(doc.id)) as unknown as LatexVersion[];
      const arr = list || [];
      setVersions(arr);
      if (arr.length > 0 && (!selectedVerId || !arr.some((v) => v.id === selectedVerId))) {
        setSelectedVerId(arr[0].id);
        setPreviewVerFile(arr[0].files?.includes('main.tex') ? 'main.tex' : arr[0].files?.[0] || 'main.tex');
      }
    } catch {
      setVersions([]);
    }
  };

  useEffect(() => {
    if (historyTrigger && historyTrigger > 0) {
      setShowHistory(true);
      loadVersions();
    }
  }, [historyTrigger]);

  useEffect(() => {
    if (!showHistory || !selectedVerId || !previewVerFile) {
      setPreviewVerContent('');
      return;
    }
    PreviewLatexVersionFile(doc.id, selectedVerId, previewVerFile)
      .then((txt) => setPreviewVerContent(txt))
      .catch(() => setPreviewVerContent('(File not present in this snapshot)'));
  }, [showHistory, doc.id, selectedVerId, previewVerFile]);

  const handleCreateNamedVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingVer(true);
    try {
      if (dirty && activeFile && !isImage && !isPDF) {
        await WriteLatexFile(doc.id, activeFile, content);
        setSavedContent(content);
      }
      const created = (await CreateLatexVersion(
        doc.id,
        verLabel.trim() || `Version ${versions.length + 1}`,
        verNote.trim()
      )) as unknown as LatexVersion;
      setVerLabel('');
      setVerNote('');
      await loadVersions();
      setSelectedVerId(created.id);
      onNotify(`Saved version "${created.label}"`);
    } finally {
      setSavingVer(false);
    }
  };

  const handleRestoreVersion = async (ver: LatexVersion) => {
    const ok = await confirm({
      title: `Restore "${ver.label}"?`,
      message:
        'Your current files will be backed up automatically before restoring all .tex and .bib files from this version.',
    });
    if (!ok) return;
    setRestoringVer(true);
    try {
      await RestoreLatexVersion(doc.id, ver.id);
      await refreshFiles();
      await loadVersions();
      // Reload active file content from disk
      if (activeFile && !isImage && !isPDF) {
        const fresh = await ReadLatexFile(doc.id, activeFile);
        setContent(fresh);
        setSavedContent(fresh);
      }
      setShowHistory(false);
      onNotify(`Restored "${ver.label}" (backup saved)`);
    } catch (err: any) {
      onNotify(`Restore failed: ${err}`);
    } finally {
      setRestoringVer(false);
    }
  };

  const handleDeleteVersion = async (ver: LatexVersion, e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await confirm({
      title: `Delete snapshot "${ver.label}"?`,
      message: 'This permanently removes this saved version snapshot.',
    });
    if (!ok) return;
    await DeleteLatexVersion(doc.id, ver.id);
    await loadVersions();
  };

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const highlightRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const pdfPageElsRef = useRef<Record<number, HTMLDivElement | null>>({});

  const dirty = content !== savedContent;
  const isImage = isImagePath(activeFile);
  const isPDF = activeFile.toLowerCase().endsWith('.pdf');

  const refreshFiles = async () => {
    try {
      const list = (await ListLatexFiles(doc.id)) as unknown as LatexFileNode[];
      setFiles(list || []);
    } catch {
      setFiles([]);
    }
  };

  // Reset when switching documents
  useEffect(() => {
    const main = doc.mainFile || 'main.tex';
    setOpenTabs([main]);
    setActiveFile(main);
    setCompileResult(null);
    setShowLog(false);
    setPdfVersion((v) => v + 1);
    refreshFiles();
  }, [doc.id]);

  // Load selected file content
  useEffect(() => {
    if (!doc.id || !activeFile) return;
    if (isImage || isPDF) {
      setContent('');
      setSavedContent('');
      return;
    }
    let cancelled = false;
    setLoadingFile(true);
    ReadLatexFile(doc.id, activeFile)
      .then((text) => {
        if (cancelled) return;
        setContent(text);
        setSavedContent(text);
      })
      .catch(() => {
        if (!cancelled) {
          setContent('');
          setSavedContent('');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingFile(false);
      });
    return () => {
      cancelled = true;
    };
  }, [doc.id, activeFile, isImage, isPDF]);

  // Load compiled PDF preview
  useEffect(() => {
    let cancelled = false;
    let task: pdfjsLib.PDFDocumentLoadingTask | null = null;
    const pdfRel =
      (isPDF ? activeFile : '') ||
      compileResult?.pdfFile ||
      (doc.mainFile || 'main.tex').replace(/\.tex$/i, '.pdf');
    const url = `/local-latex/${encodeURIComponent(doc.id)}/${pdfRel
      .split('/')
      .map(encodeURIComponent)
      .join('/')}?v=${pdfVersion}`;

    fetch(url)
      .then((resp) => {
        if (!resp.ok) throw new Error('no pdf yet');
        return resp.arrayBuffer();
      })
      .then((buf) => {
        if (cancelled || buf.byteLength === 0) return;
        task = pdfjsLib.getDocument({ data: new Uint8Array(buf) });
        return task.promise;
      })
      .then((loaded) => {
        if (cancelled || !loaded) return;
        setPdfDoc(loaded);
        setNumPages(loaded.numPages);
        setCurrentPage(1);
      })
      .catch(() => {
        if (!cancelled) {
          setPdfDoc(null);
          setNumPages(0);
        }
      });

    return () => {
      cancelled = true;
      try {
        task?.destroy();
      } catch {}
    };
  }, [doc.id, doc.mainFile, pdfVersion, compileResult?.pdfFile, activeFile, isPDF]);

  // Auto-fit PDF preview width
  useEffect(() => {
    if (!pdfDoc || zoomMode !== 'page-width' || layoutMode === 'editor') return;
    const container = previewContainerRef.current;
    if (!container) return;

    let cancelled = false;
    let baseWidth = 0;

    const recalc = () => {
      if (cancelled || baseWidth <= 0) return;
      const avail = container.clientWidth - 16;
      if (avail > 150) {
        const next = Math.max(0.5, Math.min(5.0, Math.round((avail / baseWidth) * 100) / 100));
        setPdfScale((prev) => (Math.abs(prev - next) > 0.01 ? next : prev));
      }
    };

    pdfDoc
      .getPage(1)
      .then((page) => {
        if (cancelled) return;
        baseWidth = page.getViewport({ scale: 1 }).width;
        recalc();
        requestAnimationFrame(recalc);
      })
      .catch(() => {});

    let timer: ReturnType<typeof setTimeout> | null = null;
    const ro = new ResizeObserver(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(recalc, 50);
    });
    ro.observe(container);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      ro.disconnect();
    };
  }, [pdfDoc, zoomMode, layoutMode, splitPct, showSidebar]);

  // Draggable splitter between Editor & PDF
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!draggingSplitRef.current || !splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplitPct(Math.max(25, Math.min(75, pct)));
    };
    const onUp = () => {
      draggingSplitRef.current = false;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  const openFileTab = (relPath: string) => {
    setOpenTabs((prev) => (prev.includes(relPath) ? prev : [...prev, relPath]));
    setActiveFile(relPath);
  };

  const closeFileTab = (relPath: string) => {
    setOpenTabs((prev) => {
      if (prev.length <= 1) return prev;
      const idx = prev.indexOf(relPath);
      const next = prev.filter((p) => p !== relPath);
      if (activeFile === relPath) {
        setActiveFile(next[Math.max(0, idx - 1)] || next[0]);
      }
      return next;
    });
  };

  const handleSave = async () => {
    if (!activeFile || isImage || isPDF) return;
    await WriteLatexFile(doc.id, activeFile, content);
    setSavedContent(content);
    onNotify(`Saved ${activeFile}`);
  };

  const handleCompile = async () => {
    if (compiling) return;
    setCompiling(true);
    try {
      if (dirty && activeFile && !isImage && !isPDF) {
        await WriteLatexFile(doc.id, activeFile, content);
        setSavedContent(content);
      }
      const res = (await CompileLatexDoc(doc.id, doc.mainFile || 'main.tex')) as unknown as LatexCompileResult;
      setCompileResult(res);
      if (res.ok) {
        setPdfVersion((v) => v + 1);
        setShowLog(false);
        await refreshFiles();
        onNotify(`Compiled in ${(res.durationMs / 1000).toFixed(1)}s`);
      } else {
        setShowLog(true);
        onNotify('Compile failed — check logs');
      }
    } catch (err: any) {
      setCompileResult({
        ok: false,
        log: String(err),
        engine: engineName || 'tectonic',
        durationMs: 0,
      });
      setShowLog(true);
    } finally {
      setCompiling(false);
    }
  };

  const handleCreateNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNodePath.trim() || !creatingKind) return;
    const rel = newNodePath.trim();
    try {
      await CreateLatexNode(doc.id, rel, creatingKind === 'dir');
      setCreatingKind(null);
      setNewNodePath('');
      await refreshFiles();
      if (creatingKind === 'file') openFileTab(rel);
      onNotify(`Created ${rel}`);
    } catch (err: any) {
      onNotify(String(err));
    }
  };

  const handleDeleteNode = async (node: LatexFileNode, e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await confirm({
      title: `Delete "${node.path}"?`,
      message: node.isDir ? 'This deletes the folder and its contents.' : 'This permanently removes the file.',
    });
    if (!ok) return;
    await DeleteLatexNode(doc.id, node.path);
    await refreshFiles();
    if (openTabs.includes(node.path)) closeFileTab(node.path);
    onNotify('Deleted');
  };

  const handleUploadAsset = async () => {
    try {
      const rel = await ChooseAndUploadLatexAsset(doc.id, 'figures');
      if (rel) {
        await refreshFiles();
        openFileTab(rel);
        onNotify(`Added ${rel}`);
      }
    } catch (err: any) {
      onNotify(String(err));
    }
  };

  const handleSyncBib = async () => {
    setSyncingBib(true);
    try {
      const count = await SyncLibraryBibToLatexDoc(doc.id);
      await refreshFiles();
      onNotify(`Synced ${count} Library papers → references.bib`);
    } catch (err: any) {
      onNotify(String(err));
    } finally {
      setSyncingBib(false);
    }
  };

  const wrapSelection = (before: string, after: string, fallback = '') => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? content.length;
    const selected = content.slice(start, end) || fallback;
    const next = content.slice(0, start) + before + selected + after + content.slice(end);
    setContent(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  };

  const insertAtCursor = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setContent((prev) => prev + snippet);
      return;
    }
    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? content.length;
    const next = content.slice(0, start) + snippet + content.slice(end);
    setContent(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const jumpToEditorLine = (lineNum: number) => {
    const el = textareaRef.current;
    if (!el) return;
    const lines = content.split('\n');
    let offset = 0;
    for (let i = 0; i < Math.min(lineNum - 1, lines.length); i++) {
      offset += lines[i].length + 1;
    }
    el.focus();
    el.setSelectionRange(offset, offset);
    const lineHeight = 20;
    el.scrollTop = Math.max(0, (lineNum - 4) * lineHeight);
    if (highlightRef.current) highlightRef.current.scrollTop = el.scrollTop;
    if (gutterRef.current) gutterRef.current.scrollTop = el.scrollTop;
    setActiveLine(lineNum);
  };

  const jumpToFindNext = () => {
    const q = findQuery.trim();
    const el = textareaRef.current;
    if (!q || !el) return;
    const lower = content.toLowerCase();
    const qLower = q.toLowerCase();
    const startFrom = (el.selectionEnd ?? 0) + 1;
    let idx = lower.indexOf(qLower, startFrom);
    if (idx === -1) idx = lower.indexOf(qLower, 0);
    if (idx === -1) {
      onNotify(`"${q}" not found`);
      return;
    }
    const lineNum = content.slice(0, idx).split('\n').length;
    jumpToEditorLine(lineNum);
    requestAnimationFrame(() => {
      el.setSelectionRange(idx, idx + q.length);
    });
  };

  const toggleCommentLines = () => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const lineStart = content.lastIndexOf('\n', start - 1) + 1;
    let lineEnd = content.indexOf('\n', end);
    if (lineEnd === -1) lineEnd = content.length;

    const block = content.slice(lineStart, lineEnd);
    const lines = block.split('\n');
    const allCommented = lines.every((l) => l.trim() === '' || /^\s*%/.test(l));
    const updated = lines
      .map((l) => {
        if (allCommented) return l.replace(/^(\s*)%\s?/, '$1');
        return l.trim() === '' ? l : `% ${l}`;
      })
      .join('\n');

    const next = content.slice(0, lineStart) + updated + content.slice(lineEnd);
    setContent(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(lineStart, lineStart + updated.length);
    });
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.metaKey || e.ctrlKey) {
      const k = e.key.toLowerCase();
      if (k === 's') {
        e.preventDefault();
        handleSave();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        handleCompile();
        return;
      }
      if (k === 'f') {
        e.preventDefault();
        setShowFind(true);
        return;
      }
      if (k === 'b') {
        e.preventDefault();
        wrapSelection('\\textbf{', '}', 'bold');
        return;
      }
      if (k === 'i') {
        e.preventDefault();
        wrapSelection('\\textit{', '}', 'italic');
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        toggleCommentLines();
        return;
      }
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        const el = textareaRef.current;
        if (!el) return;
        const start = el.selectionStart ?? 0;
        const lineStart = content.lastIndexOf('\n', start - 1) + 1;
        if (content.slice(lineStart, lineStart + 2) === '  ') {
          const next = content.slice(0, lineStart) + content.slice(lineStart + 2);
          setContent(next);
          requestAnimationFrame(() => {
            el.focus();
            const pos = Math.max(lineStart, start - 2);
            el.setSelectionRange(pos, pos);
          });
        }
      } else {
        insertAtCursor('  ');
      }
    }
  };

  const syncEditorScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    const t = e.currentTarget;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = t.scrollTop;
      highlightRef.current.scrollLeft = t.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = t.scrollTop;
    }
  };

  const updateCursorLine = () => {
    const el = textareaRef.current;
    if (!el) return;
    const pos = el.selectionStart ?? 0;
    setActiveLine(content.slice(0, pos).split('\n').length);
  };

  const jumpToPDFPage = (pg: number) => {
    const clamped = Math.max(1, Math.min(numPages || 1, pg));
    setCurrentPage(clamped);
    pdfPageElsRef.current[clamped]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handlePDFScroll = () => {
    const container = previewContainerRef.current;
    if (!container || numPages <= 0) return;
    const mid = container.scrollTop + container.clientHeight * 0.3;
    let best = 1;
    let bestDist = Infinity;
    for (let p = 1; p <= numPages; p++) {
      const el = pdfPageElsRef.current[p];
      if (!el) continue;
      const dist = Math.abs(el.offsetTop - mid);
      if (dist < bestDist) {
        bestDist = dist;
        best = p;
      }
    }
    if (best !== currentPage) setCurrentPage(best);
  };

  const registerPDFPageEl = React.useCallback((pg: number, el: HTMLDivElement | null) => {
    pdfPageElsRef.current[pg] = el;
  }, []);

  const contentRef = useRef(content);
  contentRef.current = content;

  const handlePDFJumpToCode = React.useCallback(
    (phrase: string) => {
      const line = findMatchingLatexLine(contentRef.current, phrase);
      if (line) {
        if (layoutMode === 'pdf') setLayoutMode('split');
        requestAnimationFrame(() => jumpToEditorLine(line));
        onNotify(`Jumped to line ${line}`);
      }
    },
    [layoutMode]
  );

  const { tree: outlineTree, total: outlineTotal } = useMemo(
    () => (activeFile.endsWith('.tex') ? parseOutlineTree(content) : { tree: [], total: 0 }),
    [content, activeFile]
  );
  const highlightedHTML = useMemo(() => highlightLatexHTML(content, activeLine), [content, activeLine]);

  const renderOutlineNodes = (nodes: OutlineItem[], depth: number): React.ReactNode => (
    <div className={depth > 0 ? 'ml-2.5 pl-2 border-l border-zinc-200/90 space-y-0.5 mt-0.5' : 'space-y-0.5'}>
      {nodes.map((item) => {
        const hasChildren = item.children.length > 0;
        const collapsed = !!collapsedOutline[item.line];
        const isActive = activeLine >= item.line && activeLine < item.endLine;

        const textStyle =
          item.level === 0
            ? 'text-[11.5px] font-semibold text-zinc-900'
            : item.level === 1
            ? 'text-[11.5px] font-medium text-zinc-700'
            : 'text-[11px] font-normal text-zinc-500';

        return (
          <div key={`${item.line}-${item.title}`}>
            <div
              onClick={() => jumpToEditorLine(item.line)}
              title={`Line ${item.line}: ${item.title}`}
              className={`group flex items-center gap-1 px-1.5 py-1 rounded cursor-pointer transition ${
                isActive
                  ? 'bg-emerald-600/12 text-emerald-900'
                  : 'hover:bg-zinc-200/60'
              }`}
            >
              {hasChildren ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCollapsedOutline((prev) => ({ ...prev, [item.line]: !prev[item.line] }));
                  }}
                  className="p-0.5 -ml-0.5 text-zinc-400 hover:text-zinc-700 shrink-0 cursor-pointer"
                >
                  {collapsed ? (
                    <ChevronRight className="w-3 h-3" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                </button>
              ) : (
                <span className="w-3.5 shrink-0 flex items-center justify-center">
                  {item.level >= 2 && (
                    <span className="w-1 h-1 rounded-full bg-zinc-300" />
                  )}
                </span>
              )}
              {item.numberLabel && (
                <span className="text-[10px] font-mono text-zinc-400 tabular-nums shrink-0">
                  {item.numberLabel}
                </span>
              )}
              <span className={`truncate ${isActive ? 'font-semibold text-emerald-900 text-[11.5px]' : textStyle}`}>
                {item.title}
              </span>
            </div>
            {hasChildren && !collapsed && renderOutlineNodes(item.children, depth + 1)}
          </div>
        );
      })}
    </div>
  );

  const filteredCitePapers = useMemo(() => {
    const q = citeQuery.trim().toLowerCase();
    return libraryPapers
      .filter(
        (p) =>
          !q ||
          p.title.toLowerCase().includes(q) ||
          p.authors.toLowerCase().includes(q) ||
          p.citeKey.toLowerCase().includes(q) ||
          (p.year || '').includes(q)
      )
      .slice(0, 30);
  }, [libraryPapers, citeQuery]);

  // Build hierarchical file tree visibility
  const visibleFiles = useMemo(() => {
    return files.filter((node) => {
      const parts = node.path.split('/');
      for (let i = 1; i < parts.length; i++) {
        const ancestor = parts.slice(0, i).join('/');
        if (collapsedDirs[ancestor]) return false;
      }
      return true;
    });
  }, [files, collapsedDirs]);

  return (
    <div className="h-full w-full flex min-h-0 bg-white">
      {/* 1. Left Overleaf Sidebar: File Tree (top) + Live File Outline (bottom) */}
      {showSidebar && (
        <aside className="w-56 shrink-0 bg-[#f6f6f7] border-r border-zinc-200/90 flex flex-col min-h-0">
          {/* File Tree Header */}
          <div className="h-9 px-2.5 border-b border-zinc-200/80 flex items-center justify-between shrink-0">
            <span className="text-[11.5px] font-semibold text-zinc-700">File tree</span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => {
                  setCreatingKind('file');
                  setNewNodePath('sections/intro.tex');
                }}
                className="p-1 rounded text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 cursor-pointer"
                title="New File"
              >
                <FilePlus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreatingKind('dir');
                  setNewNodePath('sections');
                }}
                className="p-1 rounded text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 cursor-pointer"
                title="New Folder"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleUploadAsset}
                className="p-1 rounded text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 cursor-pointer"
                title="Upload Figure / File"
              >
                <Upload className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={syncingBib}
                onClick={handleSyncBib}
                className="p-1 rounded text-zinc-500 hover:text-blue-600 hover:bg-zinc-200/70 cursor-pointer disabled:opacity-50"
                title="Sync Library → references.bib"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingBib ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {creatingKind && (
            <form onSubmit={handleCreateNode} className="p-1.5 border-b border-zinc-200/80 bg-white">
              <div className="flex items-center gap-1 border border-blue-500 rounded px-1.5 py-0.5">
                <input
                  value={newNodePath}
                  onChange={(e) => setNewNodePath(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setCreatingKind(null);
                      setNewNodePath('');
                    }
                  }}
                  placeholder={creatingKind === 'dir' ? 'sections' : 'sections/intro.tex'}
                  className="flex-1 min-w-0 text-[11.5px] font-mono bg-transparent focus:outline-none text-zinc-900"
                  autoFocus
                />
                <button type="submit" className="p-0.5 text-blue-600 hover:text-blue-800 cursor-pointer">
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          )}

          {/* File Tree List (Upper ~55%) */}
          <div className="flex-1 min-h-0 overflow-y-auto py-1.5 px-1.5 space-y-0.5">
            {visibleFiles.map((node) => {
              const depth = node.path.split('/').length - 1;
              const active = !node.isDir && activeFile === node.path;
              const collapsed = !!collapsedDirs[node.path];
              return (
                <div
                  key={node.path}
                  onClick={() => {
                    if (node.isDir) {
                      setCollapsedDirs((prev) => ({ ...prev, [node.path]: !prev[node.path] }));
                    } else {
                      openFileTab(node.path);
                    }
                  }}
                  style={{ paddingLeft: `${6 + depth * 12}px` }}
                  className={`group flex items-center justify-between pr-1.5 py-1 rounded text-[12px] cursor-pointer transition ${
                    active
                      ? 'bg-emerald-600/12 text-emerald-900 font-medium'
                      : 'text-zinc-700 hover:bg-zinc-200/55'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    {node.isDir ? (
                      <>
                        {collapsed ? (
                          <ChevronRight className="w-3 h-3 text-zinc-400 shrink-0" />
                        ) : (
                          <ChevronDown className="w-3 h-3 text-zinc-400 shrink-0" />
                        )}
                        <Folder className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                      </>
                    ) : (
                      <FileText
                        className={`w-3.5 h-3.5 shrink-0 ${
                          node.name.endsWith('.tex')
                            ? 'text-emerald-600'
                            : node.name.endsWith('.bib')
                            ? 'text-blue-600'
                            : node.name.endsWith('.pdf')
                            ? 'text-red-500'
                            : 'text-zinc-400'
                        }`}
                      />
                    )}
                    <span className="truncate text-[11.5px]">{node.name}</span>
                  </span>
                  {node.path !== 'main.tex' && (
                    <button
                      type="button"
                      onClick={(e) => handleDeleteNode(node, e)}
                      className="opacity-0 group-hover:opacity-100 p-0.5 text-zinc-400 hover:text-red-600 cursor-pointer shrink-0"
                      title="Delete"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* File Outline (Lower ~45%, Overleaf collapsible hierarchy) */}
          <div className="h-[44%] border-t border-zinc-200/90 flex flex-col min-h-[140px] bg-[#f4f4f5]">
            <div className="h-8 px-2.5 border-b border-zinc-200/80 flex items-center justify-between shrink-0">
              <span className="text-[11.5px] font-semibold text-zinc-700">File outline</span>
              <span className="text-[10px] font-mono text-zinc-400">{outlineTotal}</span>
            </div>
            <div className="flex-1 overflow-y-auto py-1.5 px-1.5">
              {outlineTree.length === 0 ? (
                <div className="px-2 py-2 text-[11px] text-zinc-400">
                  {activeFile.endsWith('.tex')
                    ? 'Add \\section{...} to see outline.'
                    : 'Open a .tex file to view outline.'}
                </div>
              ) : (
                renderOutlineNodes(outlineTree, 0)
              )}
            </div>
          </div>
        </aside>
      )}

      {/* 2 + 3. Resizable Split: Code Editor | Live PDF Preview */}
      <div ref={splitContainerRef} className="flex-1 flex min-w-0 min-h-0">
        {/* Center Pane: Overleaf File Tabs + Formatting Toolbar + Syntax-Highlighted Editor */}
        {layoutMode !== 'pdf' && (
          <div
            style={layoutMode === 'split' ? { width: `${splitPct}%` } : { flex: 1 }}
            className="min-w-0 min-h-0 flex flex-col bg-white shrink-0"
          >
            {/* Open File Tabs Bar */}
            <div className="h-9 px-1.5 pt-1 border-b border-zinc-200 bg-[#f6f6f7] flex items-end justify-between gap-1 shrink-0">
              <div className="flex items-end gap-0.5 h-full min-w-0 flex-1 overflow-x-auto overflow-y-hidden no-scrollbar">
                <button
                  type="button"
                  onClick={() => setShowSidebar((v) => !v)}
                  className={`h-7 w-7 mb-0.5 mr-1 rounded flex items-center justify-center shrink-0 cursor-pointer ${
                    showSidebar
                      ? 'text-zinc-700 hover:bg-zinc-200/70'
                      : 'bg-zinc-200 text-zinc-950'
                  }`}
                  title={showSidebar ? 'Hide File Tree' : 'Show File Tree'}
                >
                  <PanelLeft className="w-3.5 h-3.5" />
                </button>
                {openTabs.map((tabPath) => {
                  const active = activeFile === tabPath;
                  const baseName = tabPath.split('/').pop() || tabPath;
                  return (
                    <div
                      key={tabPath}
                      onClick={() => setActiveFile(tabPath)}
                      className={`group h-full max-w-[170px] pl-2.5 pr-1.5 rounded-t-md text-[11.5px] inline-flex items-center gap-1.5 shrink-0 cursor-pointer border-x border-t ${
                        active
                          ? 'bg-white border-zinc-200 text-zinc-950 font-medium -mb-px pb-px'
                          : 'bg-transparent border-transparent text-zinc-600 hover:bg-zinc-200/60'
                      }`}
                    >
                      <FileText className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span className="truncate">{baseName}</span>
                      {active && dirty && (
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                      )}
                      {openTabs.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            closeFileTab(tabPath);
                          }}
                          className="p-0.5 rounded text-zinc-400 hover:text-zinc-900 hover:bg-zinc-200/70 cursor-pointer"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Layout mode quick switcher */}
              <div className="flex items-center gap-0.5 mb-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setLayoutMode('editor')}
                  className={`p-1 rounded cursor-pointer ${
                    layoutMode === 'editor' ? 'bg-zinc-200 text-zinc-950' : 'text-zinc-500 hover:bg-zinc-200/70'
                  }`}
                  title="Editor Only"
                >
                  <Code2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutMode('split')}
                  className={`p-1 rounded cursor-pointer ${
                    layoutMode === 'split' ? 'bg-zinc-200 text-zinc-950' : 'text-zinc-500 hover:bg-zinc-200/70'
                  }`}
                  title="Split View (Editor + PDF)"
                >
                  <Columns2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutMode('pdf')}
                  className="p-1 rounded cursor-pointer text-zinc-500 hover:bg-zinc-200/70"
                  title="PDF Only"
                >
                  <FileOutput className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Overleaf Formatting & Insert Toolbar */}
            {!isImage && !isPDF && (
              <div className="h-8.5 px-2.5 border-b border-zinc-200 bg-white flex items-center justify-between gap-1 shrink-0 relative">
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => wrapSelection('\\textbf{', '}', 'bold')}
                    className="h-6.5 w-6.5 rounded flex items-center justify-center text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 cursor-pointer"
                    title="Bold (\textbf{})"
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => wrapSelection('\\textit{', '}', 'italic')}
                    className="h-6.5 w-6.5 rounded flex items-center justify-center text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 cursor-pointer"
                    title="Italic (\textit{})"
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </button>
                  <div className="w-px h-4 bg-zinc-200 mx-1" />
                  <button
                    type="button"
                    onClick={() => setShowCitePicker((v) => !v)}
                    className="h-6.5 px-2 rounded text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 inline-flex items-center gap-1 cursor-pointer"
                    title="Insert \cite{...} from Library"
                  >
                    <BookOpen className="w-3 h-3 text-blue-600" />
                    Cite
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertAtCursor('\n\\begin{equation}\n  y = f(x)\n\\end{equation}\n')
                    }
                    className="h-6.5 w-6.5 rounded flex items-center justify-center text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 cursor-pointer"
                    title="Insert Equation"
                  >
                    <Sigma className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertAtCursor(
                        '\n\\begin{figure}[t]\n\\centering\n\\includegraphics[width=\\linewidth]{figures/fig1.png}\n\\caption{Caption}\n\\label{fig:overview}\n\\end{figure}\n'
                      )
                    }
                    className="h-6.5 w-6.5 rounded flex items-center justify-center text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 cursor-pointer"
                    title="Insert Figure"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertAtCursor(
                        '\n\\begin{table}[t]\n\\centering\n\\caption{Caption}\n\\begin{tabular}{lcc}\n\\toprule\nMethod & Metric A & Metric B \\\\\n\\midrule\nBaseline & 0.0 & 0.0 \\\\\n\\bottomrule\n\\end{tabular}\n\\end{table}\n'
                      )
                    }
                    className="h-6.5 w-6.5 rounded flex items-center justify-center text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 cursor-pointer"
                    title="Insert Table"
                  >
                    <Table className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertAtCursor('\n\\begin{itemize}\n  \\item First item\n\\end{itemize}\n')
                    }
                    className="h-6.5 w-6.5 rounded flex items-center justify-center text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 cursor-pointer"
                    title="Insert Bullet List"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowFind((v) => !v)}
                    className={`h-6.5 w-6.5 rounded flex items-center justify-center cursor-pointer ${
                      showFind ? 'bg-zinc-200 text-zinc-950' : 'text-zinc-600 hover:bg-zinc-100'
                    }`}
                    title="Find (⌘F)"
                  >
                    <Search className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={!dirty}
                    className="h-6.5 px-2 rounded text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                    title="Save (⌘S)"
                  >
                    <Save className="w-3 h-3" />
                    Save
                  </button>
                </div>

                {/* Library Citation Picker Popover */}
                {showCitePicker && (
                  <div className="absolute left-20 top-full mt-1 w-80 bg-white rounded-lg shadow-xl border border-zinc-200 z-40 overflow-hidden">
                    <div className="p-2 border-b border-zinc-100 flex items-center gap-1.5">
                      <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <input
                        value={citeQuery}
                        onChange={(e) => setCiteQuery(e.target.value)}
                        placeholder="Search Library papers to cite..."
                        className="flex-1 text-xs bg-transparent focus:outline-none"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => setShowCitePicker(false)}
                        className="p-0.5 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="max-h-60 overflow-y-auto divide-y divide-zinc-100">
                      {filteredCitePapers.length === 0 ? (
                        <div className="p-3 text-xs text-zinc-400 text-center">
                          No matching papers in Library.
                        </div>
                      ) : (
                        filteredCitePapers.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              insertAtCursor(`\\cite{${p.citeKey}}`);
                              setShowCitePicker(false);
                            }}
                            className="w-full px-3 py-2 text-left hover:bg-blue-50/70 transition cursor-pointer"
                          >
                            <div className="text-[11.5px] font-medium text-zinc-900 line-clamp-1">
                              {p.title}
                            </div>
                            <div className="flex items-center justify-between text-[10.5px] text-zinc-500 mt-0.5">
                              <span className="truncate mr-2">{p.authors}</span>
                              <span className="font-mono text-blue-600 shrink-0">{p.citeKey}</span>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Inline Find Bar */}
            {showFind && (
              <div className="px-3 py-1.5 border-b border-zinc-200 bg-zinc-50 flex items-center gap-2 shrink-0">
                <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <input
                  value={findQuery}
                  onChange={(e) => setFindQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') jumpToFindNext();
                  }}
                  placeholder="Find in file... (Enter)"
                  className="flex-1 h-6.5 px-2 text-xs bg-white border border-zinc-300 rounded focus:outline-none focus:border-blue-500"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={jumpToFindNext}
                  className="h-6.5 px-2.5 text-[11px] font-medium bg-zinc-200 hover:bg-zinc-300 rounded cursor-pointer"
                >
                  Next
                </button>
                <button
                  type="button"
                  onClick={() => setShowFind(false)}
                  className="p-0.5 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Syntax-Highlighted Editor Canvas */}
            <div className="flex-1 min-h-0 flex overflow-hidden relative select-text">
              {isImage ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 bg-zinc-50 gap-4 overflow-auto">
                  <img
                    src={`/local-latex/${encodeURIComponent(doc.id)}/${activeFile
                      .split('/')
                      .map(encodeURIComponent)
                      .join('/')}`}
                    alt={activeFile}
                    className="max-w-full max-h-[60vh] rounded border border-zinc-200 shadow-xs bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(
                        `\\includegraphics[width=\\linewidth]{${activeFile}}`
                      );
                      setCopiedSnippet(true);
                      setTimeout(() => setCopiedSnippet(false), 1500);
                    }}
                    className="h-8 px-3 rounded-md text-xs font-mono bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedSnippet ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    \includegraphics&#123;{activeFile}&#125;
                  </button>
                </div>
              ) : isPDF ? (
                <div className="flex-1 flex items-center justify-center text-xs text-zinc-500 bg-zinc-50">
                  Viewing PDF asset in the right preview pane.
                </div>
              ) : loadingFile ? (
                <div className="flex-1 flex items-center justify-center text-xs text-zinc-400">
                  Loading {activeFile}...
                </div>
              ) : (
                <div className="flex-1 relative min-w-0 h-full overflow-hidden bg-white">
                  {/* Subtle Gutter Column Background */}
                  <div
                    aria-hidden
                    className="absolute inset-y-0 left-0 w-11 bg-[#fafafa] border-r border-zinc-200/80 pointer-events-none"
                  />
                  <div
                    ref={highlightRef as any}
                    aria-hidden
                    className="absolute inset-0 m-0 pl-14 pr-4 py-3 font-mono text-[12.5px] leading-[20px] whitespace-pre-wrap break-words overflow-hidden pointer-events-none text-zinc-900"
                    dangerouslySetInnerHTML={{ __html: highlightedHTML }}
                  />
                  <textarea
                    ref={textareaRef}
                    value={content}
                    onChange={(e) => {
                      setContent(e.target.value);
                      updateCursorLine();
                    }}
                    onClick={updateCursorLine}
                    onKeyUp={updateCursorLine}
                    onKeyDown={handleEditorKeyDown}
                    onScroll={syncEditorScroll}
                    spellCheck={false}
                    wrap="soft"
                    className="absolute inset-0 w-full h-full resize-none pl-14 pr-4 py-3 font-mono text-[12.5px] leading-[20px] text-transparent caret-zinc-900 bg-transparent focus:outline-none overflow-y-auto overflow-x-hidden whitespace-pre-wrap break-words selection:bg-blue-200/60"
                  />
                </div>
              )}
            </div>

            {/* Collapsible Compile Log Drawer */}
            {showLog && (
              <div className="border-t border-zinc-200 bg-zinc-950 shrink-0 flex flex-col max-h-48">
                <div className="px-3 py-1.5 border-b border-zinc-800 flex items-center justify-between text-[11px] text-zinc-300">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <ScrollText className="w-3.5 h-3.5" />
                    Compile Logs ({compileResult?.engine || engineName || 'tectonic'})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowLog(false)}
                    className="p-0.5 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <pre className="flex-1 overflow-auto px-3 py-2 text-zinc-200 text-[11px] font-mono leading-relaxed whitespace-pre-wrap select-text">
                  {compileResult?.log || 'No compile output yet.'}
                </pre>
              </div>
            )}
          </div>
        )}

        {/* Draggable Splitter Handle */}
        {layoutMode === 'split' && (
          <div
            onMouseDown={() => {
              draggingSplitRef.current = true;
            }}
            className="w-1.5 shrink-0 bg-zinc-200/80 hover:bg-blue-400/70 transition cursor-col-resize relative flex items-center justify-center"
            title="Drag to resize Editor / PDF split"
          >
            <span className="w-0.5 h-8 rounded-full bg-zinc-400/60" />
          </div>
        )}

        {/* Right Pane: Overleaf Recompile Bar + Live PDF Preview */}
        {layoutMode !== 'editor' && (
          <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#e8eaed]">
            {/* Overleaf-style Right Top Bar */}
            <div className="h-9 px-2.5 border-b border-zinc-200 bg-[#f6f6f7] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5">
                {layoutMode === 'pdf' && (
                  <button
                    type="button"
                    onClick={() => setLayoutMode('split')}
                    className="h-7 px-2 rounded text-[11px] font-medium text-zinc-700 hover:bg-zinc-200/70 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                    Split
                  </button>
                )}
                <button
                  type="button"
                  disabled={compiling}
                  onClick={handleCompile}
                  className="h-7 px-3.5 rounded-full text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  title="Recompile PDF (⌘⏎)"
                >
                  {compiling ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Play className="w-3 h-3 fill-current" />
                  )}
                  {compiling ? 'Compiling...' : 'Recompile'}
                </button>

                {/* Logs button right next to Recompile (Overleaf style) */}
                <button
                  type="button"
                  onClick={() => setShowLog((v) => !v)}
                  className={`h-7 px-2 rounded inline-flex items-center gap-1 text-[11px] transition cursor-pointer ${
                    compileResult && !compileResult.ok
                      ? 'bg-red-100 text-red-700 font-medium'
                      : showLog
                      ? 'bg-zinc-200 text-zinc-900'
                      : 'text-zinc-600 hover:bg-zinc-200/70'
                  }`}
                  title="View Compile Logs"
                >
                  {compileResult ? (
                    compileResult.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 text-red-600" />
                    )
                  ) : (
                    <ScrollText className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowHistory(true);
                    loadVersions();
                  }}
                  className="h-7 px-2 rounded text-[11px] font-medium text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/70 inline-flex items-center gap-1 cursor-pointer"
                  title="Version History & Restore"
                >
                  <History className="w-3.5 h-3.5" />
                  History
                </button>

                <button
                  type="button"
                  onClick={() => RevealLatexDocInFinder(doc.id)}
                  className="h-7 w-7 rounded flex items-center justify-center text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/70 cursor-pointer"
                  title="Open PDF / .tex folder in Finder"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Right side: Page Navigation + Zoom (exact Overleaf style) */}
              {pdfDoc && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => jumpToPDFPage(currentPage - 1)}
                    className="h-6.5 w-6 rounded flex items-center justify-center text-zinc-600 hover:bg-zinc-200/70 disabled:opacity-30 cursor-pointer"
                    title="Previous page"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={currentPage >= numPages}
                    onClick={() => jumpToPDFPage(currentPage + 1)}
                    className="h-6.5 w-6 rounded flex items-center justify-center text-zinc-600 hover:bg-zinc-200/70 disabled:opacity-30 cursor-pointer"
                    title="Next page"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-1 text-[11px] font-mono text-zinc-700 tabular-nums">
                    {currentPage} / {numPages}
                  </span>

                  <div className="w-px h-4 bg-zinc-300 mx-0.5" />

                  <button
                    type="button"
                    onClick={() => {
                      setZoomMode('custom');
                      setPdfScale((s) => Math.max(0.5, Math.round((s - 0.15) * 100) / 100));
                    }}
                    className="h-6.5 w-6 rounded flex items-center justify-center text-zinc-600 hover:bg-zinc-200/70 cursor-pointer"
                    title="Zoom out"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setZoomMode('custom');
                      setPdfScale((s) => Math.min(3.5, Math.round((s + 0.15) * 100) / 100));
                    }}
                    className="h-6.5 w-6 rounded flex items-center justify-center text-zinc-600 hover:bg-zinc-200/70 cursor-pointer"
                    title="Zoom in"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomMode('page-width')}
                    className={`h-6.5 px-1.5 rounded inline-flex items-center gap-1 text-[11px] font-mono cursor-pointer tabular-nums ${
                      zoomMode === 'page-width'
                        ? 'bg-zinc-200/90 text-zinc-950 font-semibold'
                        : 'text-zinc-600 hover:bg-zinc-200/70'
                    }`}
                    title="Fit Page Width"
                  >
                    <Maximize2 className="w-3 h-3" />
                    {Math.round(pdfScale * 100)}%
                  </button>
                </div>
              )}
            </div>

            {/* Scrollable Compiled PDF Pages */}
            <div
              ref={previewContainerRef}
              onScroll={handlePDFScroll}
              className="flex-1 min-h-0 overflow-y-auto overflow-x-auto py-2 px-2 space-y-2.5"
            >
              {!pdfDoc ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-3">
                  <div className="text-xs text-zinc-500">
                    {compiling
                      ? 'Compiling LaTeX with Tectonic (first run may download TeX packages)...'
                      : 'Click Recompile (⌘⏎) to generate the live PDF preview.'}
                  </div>
                  {!compiling && (
                    <button
                      type="button"
                      onClick={handleCompile}
                      className="h-8 px-4 rounded-full text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      Recompile
                    </button>
                  )}
                </div>
              ) : (
                Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
                  <CompiledPDFPage
                    key={pageNum}
                    pdfDoc={pdfDoc}
                    pageNum={pageNum}
                    scale={pdfScale}
                    registerEl={registerPDFPageEl}
                    onJumpToCode={handlePDFJumpToCode}
                  />
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Version History & Restore Modal */}
      {showHistory && (
        <div
          onMouseDown={backdropMouseDown(() => setShowHistory(false))}
          className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center z-50 p-4"
        >
          <div className="bg-white rounded-xl shadow-2xl border border-zinc-200 w-full max-w-4xl h-[78vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3 border-b border-zinc-200 bg-zinc-50/70 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-semibold text-zinc-900">
                  Version History — {doc.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 flex min-h-0">
              {/* Left: Save New Version + Timeline */}
              <div className="w-72 shrink-0 border-r border-zinc-200 bg-[#f7f7f8] flex flex-col min-h-0">
                <form
                  onSubmit={handleCreateNamedVersion}
                  className="p-3 border-b border-zinc-200 bg-white space-y-2 shrink-0"
                >
                  <div className="text-[11px] font-semibold text-zinc-700">
                    Save Named Version
                  </div>
                  <input
                    value={verLabel}
                    onChange={(e) => setVerLabel(e.target.value)}
                    placeholder="e.g. v1.0 Submitted to ACL"
                    className="w-full h-7.5 px-2 text-xs border border-zinc-300 rounded focus:outline-none focus:border-emerald-600"
                  />
                  <input
                    value={verNote}
                    onChange={(e) => setVerNote(e.target.value)}
                    placeholder="Optional note..."
                    className="w-full h-7 px-2 text-[11.5px] border border-zinc-200 rounded focus:outline-none focus:border-emerald-600"
                  />
                  <button
                    type="submit"
                    disabled={savingVer}
                    className="w-full h-7.5 rounded-md text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50"
                  >
                    {savingVer ? 'Saving...' : 'Save Snapshot'}
                  </button>
                </form>

                <div className="flex-1 overflow-y-auto divide-y divide-zinc-200/70">
                  {versions.length === 0 ? (
                    <div className="p-4 text-xs text-zinc-400 text-center">
                      No snapshots yet. Save a version or compile to create checkpoints.
                    </div>
                  ) : (
                    versions.map((v) => {
                      const selected = v.id === selectedVerId;
                      return (
                        <div
                          key={v.id}
                          onClick={() => {
                            setSelectedVerId(v.id);
                            if (!v.files?.includes(previewVerFile)) {
                              setPreviewVerFile(
                                v.files?.includes('main.tex') ? 'main.tex' : v.files?.[0] || 'main.tex'
                              );
                            }
                          }}
                          className={`group px-3 py-2.5 cursor-pointer transition ${
                            selected ? 'bg-white border-l-2 border-emerald-600' : 'hover:bg-zinc-200/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-medium text-zinc-900 truncate">
                              {v.label}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <span
                                className={`text-[9.5px] px-1.5 py-0.5 rounded font-medium ${
                                  v.auto
                                    ? 'bg-zinc-200/80 text-zinc-600'
                                    : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {v.auto ? 'Auto' : 'Label'}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => handleDeleteVersion(v, e)}
                                className="opacity-0 group-hover:opacity-100 p-0.5 text-zinc-400 hover:text-red-600 cursor-pointer"
                                title="Delete version"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                          {v.note && (
                            <p className="text-[11px] text-zinc-500 mt-0.5 line-clamp-2">{v.note}</p>
                          )}
                          <div className="text-[10.5px] font-mono text-zinc-400 mt-1">
                            {v.createdAt.replace('T', ' ').slice(0, 16)} · {v.files?.length || 0} files
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right: Snapshot File Preview + Restore Action */}
              <div className="flex-1 min-w-0 flex flex-col bg-white">
                {(() => {
                  const activeVer = versions.find((v) => v.id === selectedVerId);
                  if (!activeVer) {
                    return (
                      <div className="flex-1 flex items-center justify-center text-xs text-zinc-400">
                        Select a version on the left to inspect or restore.
                      </div>
                    );
                  }
                  return (
                    <>
                      <div className="px-4 py-2.5 border-b border-zinc-200 flex items-center justify-between gap-2 shrink-0">
                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                          {(activeVer.files || []).map((f) => (
                            <button
                              key={f}
                              type="button"
                              onClick={() => setPreviewVerFile(f)}
                              className={`h-6.5 px-2 rounded text-[11px] font-mono cursor-pointer shrink-0 ${
                                previewVerFile === f
                                  ? 'bg-zinc-900 text-white'
                                  : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                              }`}
                            >
                              {f}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          disabled={restoringVer}
                          onClick={() => handleRestoreVersion(activeVer)}
                          className="h-7.5 px-3 rounded-md text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {restoringVer ? 'Restoring...' : 'Restore this version'}
                        </button>
                      </div>
                      <pre className="flex-1 overflow-auto p-4 font-mono text-[11.5px] leading-relaxed text-zinc-800 bg-[#fafafa] whitespace-pre select-text">
                        {previewVerContent}
                      </pre>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
