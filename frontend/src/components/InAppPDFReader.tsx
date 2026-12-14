import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import 'pdfjs-dist/web/pdf_viewer.css';
import {
  ArrowLeft,
  ZoomIn,
  ZoomOut,
  Plus,
  Trash2,
  Copy,
  Check,
  Upload,
  MessageSquare,
  ChevronUp,
  ChevronDown,
  FileText,
  PanelRight,
  Highlighter,
  Underline,
  StickyNote,
  Maximize2,
} from 'lucide-react';
import { HighlightRect, LibraryHighlight, LibraryPaper } from '../types';
import {
  AttachPDFBase64ToPaper,
  ChooseAndAttachPDF,
  GetLibraryHighlights,
  GetPaperBibTeX,
  SaveLibraryHighlights,
  SaveLibraryPaper,
} from '../../wailsjs/go/main/App';
import { useEscapeDismiss } from '../hooks/useEscapeDismiss';
import { useConfirm } from './ConfirmProvider';
import { fetchPDFBytes } from '../utils/pdfLoader';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

interface Props {
  paper: LibraryPaper;
  embedded?: boolean;
  onPaperUpdated: (updated: LibraryPaper) => void;
  onClose: () => void;
}

const HIGHLIGHT_COLORS: {
  id: string;
  label: string;
  swatch: string;
  overlay: string;
  underline: string;
}[] = [
  { id: 'yellow', label: 'Yellow', swatch: 'bg-[#fde047]', overlay: 'rgba(250, 204, 21, 0.36)', underline: '#eab308' },
  { id: 'sky', label: 'Blue', swatch: 'bg-[#7dd3fc]', overlay: 'rgba(56, 189, 248, 0.30)', underline: '#0284c7' },
  { id: 'emerald', label: 'Green', swatch: 'bg-[#86efac]', overlay: 'rgba(74, 222, 128, 0.30)', underline: '#16a34a' },
  { id: 'rose', label: 'Rose', swatch: 'bg-[#fda4af]', overlay: 'rgba(251, 113, 133, 0.30)', underline: '#e11d48' },
];

const NOTE_KINDS: Record<string, { label: string; dot: string }> = {
  highlight: { label: 'Highlight', dot: 'bg-amber-500' },
  underline: { label: 'Underline', dot: 'bg-sky-500' },
  idea: { label: 'Key Idea', dot: 'bg-blue-600' },
  evidence: { label: 'Evidence', dot: 'bg-emerald-600' },
  gap: { label: 'Gap / Limit', dot: 'bg-rose-500' },
  thought: { label: 'My Thought', dot: 'bg-zinc-700' },
};

function getOverlayColor(color: string) {
  return HIGHLIGHT_COLORS.find((c) => c.id === color)?.overlay || HIGHLIGHT_COLORS[0].overlay;
}

function getUnderlineColor(color: string) {
  return HIGHLIGHT_COLORS.find((c) => c.id === color)?.underline || HIGHLIGHT_COLORS[0].underline;
}

/** Merge adjacent DOMRects on the same line into clean continuous normalized [0..1] bars like Zotero 7 */
function computeNormalizedRects(range: Range, pageEl: HTMLElement): HighlightRect[] {
  const pageBox = pageEl.getBoundingClientRect();
  if (pageBox.width <= 0 || pageBox.height <= 0) return [];

  const raw = Array.from(range.getClientRects())
    .filter((r) => r.width > 1 && r.height > 2)
    .map((r) => {
      // Trim slight vertical line-box ascent/descent padding so highlights hug letters cleanly like Zotero 7
      const trimY = Math.min(r.height * 0.1, 2.2);
      const top = r.top + trimY;
      const height = Math.max(2, r.height - trimY * 2);
      return {
        x: Math.max(0, (r.left - pageBox.left) / pageBox.width),
        y: Math.max(0, (top - pageBox.top) / pageBox.height),
        w: Math.min(1, r.width / pageBox.width),
        h: Math.min(1, height / pageBox.height),
      };
    });

  if (raw.length <= 1) return raw;

  // Group into visual lines by vertical-center proximity, then sort left-to-right within each line
  const lines: HighlightRect[][] = [];
  for (const r of raw) {
    const cy = r.y + r.h / 2;
    let placed = false;
    for (const line of lines) {
      const ref = line[0];
      const refCy = ref.y + ref.h / 2;
      if (Math.abs(cy - refCy) <= Math.max(r.h, ref.h) * 0.55) {
        line.push(r);
        placed = true;
        break;
      }
    }
    if (!placed) lines.push([r]);
  }

  // Merge word rects on the same line into continuous bars (preserving 2-column gutters > 4.5% page width)
  const merged: HighlightRect[] = [];
  for (const line of lines) {
    line.sort((a, b) => a.x - b.x);
    let cur = { ...line[0] };
    for (let i = 1; i < line.length; i++) {
      const next = line[i];
      const gapX = next.x - (cur.x + cur.w);
      if (gapX <= 0.045) {
        const right = Math.max(cur.x + cur.w, next.x + next.w);
        const bottom = Math.max(cur.y + cur.h, next.y + next.h);
        cur.x = Math.min(cur.x, next.x);
        cur.y = Math.min(cur.y, next.y);
        cur.w = right - cur.x;
        cur.h = bottom - cur.y;
      } else {
        merged.push(cur);
        cur = { ...next };
      }
    }
    merged.push(cur);
  }

  // Prevent vertical overlap seams between consecutive lines (keep crisp 1-2px breathing gap)
  merged.sort((a, b) => a.y - b.y || a.x - b.x);
  const gap = 0.0012;
  for (let i = 1; i < merged.length; i++) {
    const prev = merged[i - 1];
    const cur = merged[i];
    if (Math.abs(prev.y - cur.y) >= 0.004 && prev.y + prev.h > cur.y - gap) {
      const mid = (prev.y + prev.h + cur.y) / 2;
      prev.h = Math.max(0.003, mid - gap / 2 - prev.y);
      const newTop = mid + gap / 2;
      cur.h = Math.max(0.003, cur.y + cur.h - newTop);
      cur.y = newTop;
    }
  }
  return merged;
}

interface SinglePageProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNum: number;
  scale: number;
  highlights: LibraryHighlight[];
  liveRects: HighlightRect[];
  liveKind: 'none' | 'highlight' | 'underline';
  liveColor: string;
  activeHighlightId: string | null;
  onHighlightClick: (hl: LibraryHighlight) => void;
  registerPageEl: (pageNum: number, el: HTMLDivElement | null) => void;
}

const EMPTY_HIGHLIGHTS: LibraryHighlight[] = [];
const EMPTY_RECTS: HighlightRect[] = [];

const PDFPageCard: React.FC<SinglePageProps> = React.memo(({
  pdfDoc,
  pageNum,
  scale,
  highlights,
  liveRects,
  liveKind,
  liveColor,
  activeHighlightId,
  onHighlightClick,
  registerPageEl,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(pageNum <= 3);
  const [dims, setDims] = useState<{ w: number; h: number }>({
    w: Math.round(612 * scale),
    h: Math.round(792 * scale),
  });

  useEffect(() => {
    registerPageEl(pageNum, containerRef.current);
    return () => registerPageEl(pageNum, null);
  }, [pageNum]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
          }
        }
      },
      { rootMargin: '900px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;
    let textLayerInstance: pdfjsLib.TextLayer | null = null;

    pdfDoc.getPage(pageNum).then(async (page) => {
      if (cancelled) return;
      const viewport = page.getViewport({ scale });
      setDims({ w: Math.round(viewport.width), h: Math.round(viewport.height) });

      if (!visible) return;
      const canvas = canvasRef.current;
      const textDiv = textLayerRef.current;
      if (!canvas || !textDiv) return;

      const dpr = window.devicePixelRatio || 1;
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
          // Official PDF.js anti-jump element: prevents selection jumping when dragging across line gaps
          const endOfContent = document.createElement('div');
          endOfContent.className = 'endOfContent';
          textDiv.appendChild(endOfContent);
        }
      } catch {
        // ignore cancelled render
      }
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
  }, [pdfDoc, pageNum, scale, visible]);

  return (
    <div
      ref={containerRef}
      data-page-number={pageNum}
      style={{ width: dims.w, height: dims.h }}
      className="relative mx-auto bg-white shadow-sm border border-zinc-200/90 select-text"
    >
      <canvas ref={canvasRef} className="block pointer-events-none" />

      {/* Highlight & Underline Overlay Layer */}
      <div className="absolute inset-0 pointer-events-none z-10">
        {highlights.map((hl) =>
          (hl.rects || []).map((r, idx) => {
            const isUnderline = hl.kind === 'underline';
            return (
              <div
                key={`${hl.id}-${idx}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onHighlightClick(hl);
                }}
                style={{
                  left: `${r.x * 100}%`,
                  top: `${r.y * 100}%`,
                  width: `${r.w * 100}%`,
                  height: `${r.h * 100}%`,
                  backgroundColor: isUnderline ? 'transparent' : getOverlayColor(hl.color),
                  borderBottom: isUnderline ? `2px solid ${getUnderlineColor(hl.color)}` : undefined,
                }}
                className={`absolute rounded-[2px] pointer-events-auto cursor-pointer transition ${
                  activeHighlightId === hl.id ? 'ring-1 ring-blue-500/85' : ''
                }`}
                title={hl.comment || `${hl.text} (Click then press Delete to remove)`}
              />
            );
          })
        )}

        {/* Live Continuous Selection Preview (replaces jagged word-by-word native ::selection) */}
        {liveRects.map((r, idx) => (
          <div
            key={`live-${idx}`}
            style={{
              left: `${r.x * 100}%`,
              top: `${r.y * 100}%`,
              width: `${r.w * 100}%`,
              height: `${r.h * 100}%`,
              backgroundColor:
                liveKind === 'underline'
                  ? 'transparent'
                  : liveKind === 'highlight'
                  ? getOverlayColor(liveColor)
                  : 'rgba(59, 130, 246, 0.22)',
              borderBottom:
                liveKind === 'underline'
                  ? `2px solid ${getUnderlineColor(liveColor)}`
                  : undefined,
            }}
            className="absolute rounded-[2px] pointer-events-none"
          />
        ))}
      </div>

      {/* PDF.js Selectable Text Layer */}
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
        onClick={(e) => {
          const sel = window.getSelection();
          if (sel && !sel.isCollapsed) return;
          const box = containerRef.current?.getBoundingClientRect();
          if (!box || box.width <= 0 || box.height <= 0) return;
          const nx = (e.clientX - box.left) / box.width;
          const ny = (e.clientY - box.top) / box.height;
          const hit = highlights.find((hl) =>
            (hl.rects || []).some(
              (r) => nx >= r.x && nx <= r.x + r.w && ny >= r.y && ny <= r.y + r.h
            )
          );
          if (hit) {
            e.stopPropagation();
            onHighlightClick(hit);
          }
        }}
        className="textLayer z-20"
      />

      <div className="absolute bottom-1.5 right-2.5 text-[10px] font-mono text-zinc-400 pointer-events-none select-none">
        {pageNum}
      </div>
    </div>
  );
});

export const InAppPDFReader: React.FC<Props> = ({ paper, embedded, onPaperUpdated, onClose }) => {
  const confirm = useConfirm();
  useEscapeDismiss(!embedded, onClose);

  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoomMode, setZoomMode] = useState<'page-width' | 'custom'>('page-width');
  const [scale, setScale] = useState(1.45);
  const [pdfError, setPdfError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [showRightPanel, setShowRightPanel] = useState(!embedded);
  const [activeColor, setActiveColor] = useState('yellow');
  const [toolMode, setToolMode] = useState<'none' | 'highlight' | 'underline'>('none');

  const [highlights, setHighlights] = useState<LibraryHighlight[]>([]);
  const [activeHlId, setActiveHlId] = useState<string | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');

  // Floating text selection popover
  const [selPopup, setSelPopup] = useState<{
    x: number;
    y: number;
    page: number;
    text: string;
    rects: HighlightRect[];
  } | null>(null);

  // Live continuous merged selection rects (updated smoothly on selectionchange)
  const [liveSel, setLiveSel] = useState<{ page: number; rects: HighlightRect[] } | null>(null);

  // Right pane tabs: Notes & Highlights | Summary & BibTeX
  const [sideTab, setSideTab] = useState<'notes' | 'summary'>('notes');
  const [noteKind, setNoteKind] = useState('idea');
  const [noteText, setNoteText] = useState('');

  const [summary, setSummary] = useState(paper.summary || '');
  const [limitations, setLimitations] = useState(paper.limitations || '');
  const [citeKey, setCiteKey] = useState(paper.citeKey || '');
  const [bibtexPreview, setBibtexPreview] = useState('');
  const [dirtySummary, setDirtySummary] = useState(false);
  const [copiedMode, setCopiedMode] = useState('');

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageElsRef = useRef<Record<number, HTMLDivElement | null>>({});

  // Load highlights & BibTeX preview
  useEffect(() => {
    GetLibraryHighlights(paper.id)
      .then((list) => setHighlights((list as unknown as LibraryHighlight[]) || []))
      .catch(() => setHighlights([]));
    GetPaperBibTeX(paper.id)
      .then((bib) => setBibtexPreview(bib))
      .catch(() => setBibtexPreview(''));
  }, [paper.id]);

  // Load PDF document from /local-pdf/<pdfFile> on main thread (avoids WKWebView worker fetch aborts)
  useEffect(() => {
    if (!paper.pdfFile) {
      setPdfDoc(null);
      setNumPages(0);
      setPdfError('');
      return;
    }
    let cancelled = false;
    let task: pdfjsLib.PDFDocumentLoadingTask | null = null;
    setPdfError('');

    fetchPDFBytes(paper.pdfFile, paper.updatedAt)
      .then((data) => {
        if (cancelled) return;
        task = pdfjsLib.getDocument({ data });
        return task.promise;
      })
      .then((doc) => {
        if (cancelled || !doc) return;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setCurrentPage(1);
      })
      .catch((err) => {
        if (cancelled) return;
        setPdfError(err?.message || 'Unable to load PDF');
      });

    return () => {
      cancelled = true;
      try {
        task?.destroy();
      } catch {}
    };
  }, [paper.pdfFile, paper.updatedAt]);

  // Default to Zoom to Page Width (auto-recomputes on PDF load, resize, or panel toggle)
  useEffect(() => {
    if (!pdfDoc || zoomMode !== 'page-width') return;
    const container = scrollContainerRef.current;
    if (!container) return;

    let cancelled = false;
    let baseWidth = 0;

    const recalc = () => {
      if (cancelled || baseWidth <= 0) return;
      const avail = container.clientWidth - 18;
      if (avail > 150) {
        const next = Math.max(0.5, Math.min(5.0, Math.round((avail / baseWidth) * 100) / 100));
        setScale((prev) => (Math.abs(prev - next) > 0.01 ? next : prev));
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
      timer = setTimeout(recalc, 120);
    });
    ro.observe(container);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      ro.disconnect();
    };
  }, [pdfDoc, zoomMode, showRightPanel]);

  const persistHighlights = async (next: LibraryHighlight[]) => {
    setHighlights(next);
    await SaveLibraryHighlights(paper.id, next as any);
  };

  // Press Delete / Backspace to delete the currently selected highlight or underline (Zotero 7 style)
  useEffect(() => {
    if (!activeHlId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Backspace' && e.key !== 'Delete') return;
      const el = document.activeElement;
      if (
        el &&
        (el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.tagName === 'SELECT' ||
          (el as HTMLElement).isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      const targetId = activeHlId;
      setActiveHlId(null);
      setHighlights((prev) => {
        const next = prev.filter((h) => h.id !== targetId);
        SaveLibraryHighlights(paper.id, next as any);
        return next;
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeHlId, paper.id]);

  // Render continuous line-merged selection preview in real time while dragging (Zotero 7 style)
  useEffect(() => {
    let rafId = 0;
    const onSelectionChange = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
          setLiveSel((prev) => (prev ? null : prev));
          return;
        }
        const range = sel.getRangeAt(0);
        const container = scrollContainerRef.current;
        if (!container || !container.contains(range.commonAncestorContainer)) {
          setLiveSel((prev) => (prev ? null : prev));
          return;
        }
        let node: Node | null = range.commonAncestorContainer;
        let pageEl: HTMLElement | null = null;
        while (node) {
          if (node instanceof HTMLElement && node.dataset?.pageNumber) {
            pageEl = node;
            break;
          }
          node = node.parentNode;
        }
        if (!pageEl) {
          setLiveSel((prev) => (prev ? null : prev));
          return;
        }
        const page = parseInt(pageEl.dataset.pageNumber || '1', 10);
        const rects = computeNormalizedRects(range, pageEl);
        setLiveSel(rects.length > 0 ? { page, rects } : null);
      });
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('selectionchange', onSelectionChange);
    };
  }, []);

  const handleViewerMouseUp = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      setSelPopup(null);
      return;
    }
    const text = sel.toString().trim();
    if (!text) {
      setSelPopup(null);
      return;
    }
    const range = sel.getRangeAt(0);
    let node: Node | null = range.commonAncestorContainer;
    let pageEl: HTMLElement | null = null;
    while (node) {
      if (node instanceof HTMLElement && node.dataset?.pageNumber) {
        pageEl = node;
        break;
      }
      node = node.parentNode;
    }
    if (!pageEl) {
      setSelPopup(null);
      return;
    }
    const page = parseInt(pageEl.dataset.pageNumber || '1', 10);
    const rects = computeNormalizedRects(range, pageEl);
    if (rects.length === 0) {
      setSelPopup(null);
      return;
    }
    const bounding = range.getBoundingClientRect();
    const payload = {
      x: bounding.left + bounding.width / 2,
      y: Math.max(52, bounding.top - 10),
      page,
      text,
      rects,
    };

    // If Highlight or Underline Mode is toggled ON in toolbar, immediately apply on mouse-up (Zotero 7 style)
    if (toolMode !== 'none') {
      const hl: LibraryHighlight = {
        id: `hl-${Date.now()}`,
        page: payload.page,
        text: payload.text,
        comment: '',
        color: activeColor,
        kind: toolMode,
        rects: payload.rects,
        createdAt: new Date().toISOString(),
      };
      window.getSelection()?.removeAllRanges();
      setSelPopup(null);
      setLiveSel(null);
      persistHighlights([hl, ...highlights]);
      return;
    }

    setSelPopup(payload);
  };

  const createHighlightFromSelection = async (
    color: string,
    openComment: boolean,
    kind: 'highlight' | 'underline' = 'highlight'
  ) => {
    if (!selPopup) return;
    const hl: LibraryHighlight = {
      id: `hl-${Date.now()}`,
      page: selPopup.page,
      text: selPopup.text,
      comment: '',
      color,
      kind,
      rects: selPopup.rects,
      createdAt: new Date().toISOString(),
    };
    window.getSelection()?.removeAllRanges();
    setSelPopup(null);
    setLiveSel(null);
    await persistHighlights([hl, ...highlights]);
    if (openComment) {
      setShowRightPanel(true);
      setSideTab('notes');
      setActiveHlId(hl.id);
      setEditingCommentId(hl.id);
      setCommentDraft('');
    }
  };

  const handleAddStandaloneNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    const item: LibraryHighlight = {
      id: `note-${Date.now()}`,
      page: currentPage,
      text: noteText.trim(),
      color: 'yellow',
      kind: noteKind,
      rects: [],
      createdAt: new Date().toISOString(),
    };
    await persistHighlights([item, ...highlights]);
    setNoteText('');
  };

  const handleSaveComment = async (hlId: string) => {
    const next = highlights.map((h) =>
      h.id === hlId ? { ...h, comment: commentDraft.trim() } : h
    );
    setEditingCommentId(null);
    await persistHighlights(next);
  };

  const handleDeleteHighlight = async (hlId: string) => {
    const ok = await confirm({
      title: 'Delete this highlight / note?',
    });
    if (!ok) return;
    await persistHighlights(highlights.filter((h) => h.id !== hlId));
  };

  const scrollToHighlight = (hl: LibraryHighlight) => {
    setActiveHlId(hl.id);
    const pageEl = pageElsRef.current[hl.page];
    const scroller = scrollContainerRef.current;
    if (!pageEl || !scroller) return;
    const yOffset = hl.rects && hl.rects.length > 0 ? hl.rects[0].y * pageEl.clientHeight : 0;
    const targetTop = pageEl.offsetTop + yOffset - 80;
    scroller.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
    setCurrentPage(hl.page);
  };

  const jumpToPage = (p: number) => {
    const clamped = Math.max(1, Math.min(numPages || 1, p));
    setCurrentPage(clamped);
    const pageEl = pageElsRef.current[clamped];
    pageEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleViewerScroll = () => {
    if (selPopup) setSelPopup(null);
    const scroller = scrollContainerRef.current;
    if (!scroller) return;
    const mid = scroller.scrollTop + scroller.clientHeight * 0.35;
    for (let p = 1; p <= numPages; p++) {
      const el = pageElsRef.current[p];
      if (el && el.offsetTop + el.clientHeight >= mid) {
        if (p !== currentPage) setCurrentPage(p);
        break;
      }
    }
  };

  const handleAttachDialog = async () => {
    setUploading(true);
    try {
      const updated = (await ChooseAndAttachPDF(paper.id)) as unknown as LibraryPaper;
      if (updated && updated.id) {
        onPaperUpdated(updated);
      }
    } finally {
      setUploading(false);
    }
  };

  const handleDropPDF = async (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file || !file.name.toLowerCase().endsWith('.pdf')) return;
    setUploading(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const b64 = String(reader.result || '');
        const updated = (await AttachPDFBase64ToPaper(paper.id, b64)) as unknown as LibraryPaper;
        if (updated && updated.id) onPaperUpdated(updated);
      } finally {
        setUploading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSummaryAndCite = async () => {
    const updated = (await SaveLibraryPaper({
      ...paper,
      citeKey: citeKey.trim() || paper.citeKey,
      summary: summary.trim(),
      limitations: limitations.trim(),
    } as any)) as unknown as LibraryPaper;
    onPaperUpdated(updated);
    const bib = await GetPaperBibTeX(updated.id);
    setBibtexPreview(bib);
    setDirtySummary(false);
  };

  const copyText = (txt: string, mode: string) => {
    navigator.clipboard.writeText(txt);
    setCopiedMode(mode);
    setTimeout(() => setCopiedMode(''), 1500);
  };

  const registerPageEl = useCallback((pageNum: number, el: HTMLDivElement | null) => {
    pageElsRef.current[pageNum] = el;
  }, []);

  const handleHighlightClick = useCallback((hl: LibraryHighlight) => {
    setActiveHlId(hl.id);
    setSideTab('notes');
  }, []);

  const highlightsByPage = useMemo(() => {
    const map = new Map<number, LibraryHighlight[]>();
    for (const h of highlights) {
      if (!h.rects || h.rects.length === 0) continue;
      const list = map.get(h.page);
      if (list) list.push(h);
      else map.set(h.page, [h]);
    }
    return map;
  }, [highlights]);

  const sortedHighlights = useMemo(
    () =>
      [...highlights].sort((a, b) => {
        if (a.page !== b.page) return a.page - b.page;
        const ay = a.rects?.[0]?.y ?? 1;
        const by = b.rects?.[0]?.y ?? 1;
        return ay - by;
      }),
    [highlights]
  );

  const handleFitWidth = async () => {
    setZoomMode('page-width');
    if (!pdfDoc || !scrollContainerRef.current) return;
    try {
      const page = await pdfDoc.getPage(currentPage || 1);
      const base = page.getViewport({ scale: 1 });
      const avail = scrollContainerRef.current.clientWidth - 18;
      if (avail > 150 && base.width > 0) {
        const next = Math.max(0.5, Math.min(5.0, Math.round((avail / base.width) * 100) / 100));
        setScale(next);
      }
    } catch {}
  };

  return (
    <div
      className={
        embedded
          ? 'h-full w-full bg-white flex flex-col select-none min-h-0'
          : 'fixed inset-0 bg-white z-50 flex flex-col select-none'
      }
    >
      {/* Zotero 7 Single-Row PDF Reader Toolbar */}
      <header
        className={`h-9 px-3 border-b border-zinc-200 bg-[#f6f6f7] flex items-center justify-between gap-3 shrink-0 ${
          embedded ? '' : 'h-11 mac-drag pl-20'
        }`}
      >
        {/* Left: Back (if modal) + Zoom + Fit Width + Page Navigation */}
        <div className="mac-no-drag flex items-center gap-1 shrink-0">
          {!embedded && (
            <button
              onClick={onClose}
              className="h-7 px-2 mr-1 inline-flex items-center gap-1 rounded text-xs font-medium text-zinc-700 hover:text-zinc-950 hover:bg-zinc-200/70 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
          )}
          {pdfDoc && (
            <>
              <button
                onClick={() => {
                  setZoomMode('custom');
                  setScale((s) => Math.max(0.6, Math.round((s - 0.15) * 100) / 100));
                }}
                className="h-7 w-7 rounded flex items-center justify-center text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/70 cursor-pointer"
                title="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  setZoomMode('custom');
                  setScale((s) => Math.min(3.0, Math.round((s + 0.15) * 100) / 100));
                }}
                className="h-7 w-7 rounded flex items-center justify-center text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/70 cursor-pointer"
                title="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleFitWidth}
                className={`h-7 px-1.5 rounded flex items-center gap-1 text-[11px] font-mono cursor-pointer tabular-nums ${
                  zoomMode === 'page-width'
                    ? 'bg-zinc-200/90 text-zinc-950 font-semibold'
                    : 'text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/70'
                }`}
                title="Zoom to Page Width"
              >
                <Maximize2 className="w-3 h-3" />
                {Math.round(scale * 100)}%
              </button>

              <div className="w-px h-4 bg-zinc-300/80 mx-1" />

              <button
                onClick={() => jumpToPage(currentPage - 1)}
                disabled={currentPage <= 1}
                className="h-7 w-6 rounded flex items-center justify-center text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/70 disabled:opacity-30 cursor-pointer"
                title="Previous page"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => jumpToPage(currentPage + 1)}
                disabled={currentPage >= numPages}
                className="h-7 w-6 rounded flex items-center justify-center text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/70 disabled:opacity-30 cursor-pointer"
                title="Next page"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 text-[11.5px] font-mono text-zinc-700 tabular-nums">
                {currentPage} / {numPages}
              </span>
            </>
          )}
        </div>

        {/* Center: Zotero Annotation Tools (Highlight + Underline + Colors + Note) */}
        <div className="mac-no-drag flex items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center gap-1 px-1.5 h-7 rounded-md bg-white border border-zinc-200/90">
            <button
              type="button"
              onClick={() => setToolMode((m) => (m === 'highlight' ? 'none' : 'highlight'))}
              title={
                toolMode === 'highlight'
                  ? 'Highlight Mode ON — drag text to highlight'
                  : 'Highlight Text'
              }
              className={`h-5.5 px-1.5 rounded flex items-center justify-center transition cursor-pointer ${
                toolMode === 'highlight'
                  ? 'bg-blue-600 text-white'
                  : 'text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100'
              }`}
            >
              <Highlighter className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setToolMode((m) => (m === 'underline' ? 'none' : 'underline'))}
              title={
                toolMode === 'underline'
                  ? 'Underline Mode ON — drag text to underline'
                  : 'Underline Text'
              }
              className={`h-5.5 px-1.5 rounded flex items-center justify-center transition cursor-pointer ${
                toolMode === 'underline'
                  ? 'bg-blue-600 text-white'
                  : 'text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100'
              }`}
            >
              <Underline className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-3.5 bg-zinc-200" />
            {HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setActiveColor(c.id);
                  if (toolMode === 'none') setToolMode('highlight');
                }}
                title={`${toolMode === 'underline' ? 'Underline' : 'Highlight'} ${c.label}`}
                className={`w-5 h-5 shrink-0 rounded-full flex items-center justify-center cursor-pointer border ${
                  activeColor === c.id ? 'border-zinc-900' : 'border-transparent hover:border-zinc-300'
                }`}
              >
                <span className={`w-3 h-3 shrink-0 rounded-full ${c.swatch} border border-black/15`} />
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setShowRightPanel(true);
              setSideTab('notes');
            }}
            className="h-7 px-2 rounded-md text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/70 inline-flex items-center gap-1 text-[11.5px] cursor-pointer"
            title="Add Note"
          >
            <StickyNote className="w-3.5 h-3.5" />
            <span>Note</span>
          </button>
        </div>

        {/* Right: Quick Cite, Replace PDF, Toggle Right Notes Drawer */}
        <div className="mac-no-drag flex items-center gap-1 shrink-0">
          <button
            onClick={() => copyText(`\\cite{${paper.citeKey}}`, 'cite')}
            className="h-7 px-2 inline-flex items-center gap-1 rounded text-[11px] font-mono text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/70 cursor-pointer"
            title={`Copy \\cite{${paper.citeKey}}`}
          >
            {copiedMode === 'cite' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
            \cite
          </button>
          <button
            onClick={handleAttachDialog}
            className="h-7 w-7 rounded flex items-center justify-center text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/70 cursor-pointer"
            title={paper.pdfFile ? 'Replace PDF file' : 'Attach PDF file'}
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-4 bg-zinc-300/80 mx-0.5" />
          <button
            type="button"
            onClick={() => setShowRightPanel((v) => !v)}
            className={`h-7 px-2 rounded inline-flex items-center gap-1 text-[11.5px] transition cursor-pointer ${
              showRightPanel
                ? 'bg-zinc-200/90 text-zinc-950 font-medium'
                : 'text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/70'
            }`}
            title={showRightPanel ? 'Hide Notes & Info Panel' : 'Show Notes & Info Panel'}
          >
            <PanelRight className="w-3.5 h-3.5" />
            {highlights.length > 0 && (
              <span className="text-[10.5px] font-mono tabular-nums">{highlights.length}</span>
            )}
          </button>
        </div>
      </header>

      {/* Split Workspace: Left = PDF Viewer | Right = Notes & Summary */}
      <div className="flex-1 flex min-h-0">
        {/* Left: PDF Canvas & Text Selection Area */}
        <div
          ref={scrollContainerRef}
          onScroll={handleViewerScroll}
          onMouseDown={() => {
            if (activeHlId) setActiveHlId(null);
          }}
          onMouseUp={handleViewerMouseUp}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDropPDF}
          className="flex-1 overflow-y-auto bg-zinc-200/75 py-3 px-2 relative"
        >
          {!paper.pdfFile ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3">
              <div className="w-12 h-12 rounded-xl bg-white border border-zinc-200 flex items-center justify-center shadow-2xs">
                <FileText className="w-6 h-6 text-zinc-400" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-zinc-900">Chưa có file PDF cho bài báo này</h3>
                <p className="text-xs text-zinc-500 leading-relaxed">
                  Kéo thả file <code>.pdf</code> trực tiếp vào đây hoặc bấm nút bên dưới để lưu bản copy vào thư viện Shoko và đọc/highlight ngay trong app.
                </p>
              </div>
              <button
                disabled={uploading}
                onClick={handleAttachDialog}
                className="h-9 px-4 inline-flex items-center gap-1.5 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-xs cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploading ? 'Copying PDF...' : 'Choose PDF File'}
              </button>
            </div>
          ) : pdfError ? (
            <div className="p-6 text-center text-xs text-red-600">{pdfError}</div>
          ) : !pdfDoc ? (
            <div className="h-full flex items-center justify-center text-xs text-zinc-500">
              Loading PDF...
            </div>
          ) : (
            <div className="space-y-5">
              {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
                <PDFPageCard
                  key={pageNum}
                  pdfDoc={pdfDoc}
                  pageNum={pageNum}
                  scale={scale}
                  highlights={highlightsByPage.get(pageNum) || EMPTY_HIGHLIGHTS}
                  liveRects={liveSel?.page === pageNum ? liveSel.rects : EMPTY_RECTS}
                  liveKind={toolMode}
                  liveColor={activeColor}
                  activeHighlightId={activeHlId}
                  onHighlightClick={handleHighlightClick}
                  registerPageEl={registerPageEl}
                />
              ))}
            </div>
          )}

          {/* Floating Highlight Popover on Text Selection */}
          {selPopup && (
            <div
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onMouseUp={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                left: selPopup.x,
                top: selPopup.y,
                transform: 'translate(-50%, -100%)',
              }}
              className="z-50 bg-zinc-900 text-white rounded-lg shadow-xl px-2 py-1.5 flex items-center gap-1.5 border border-zinc-700"
            >
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c.id}
                  onClick={() => createHighlightFromSelection(c.id, false, 'highlight')}
                  title={`Highlight ${c.label}`}
                  className={`w-5 h-5 shrink-0 rounded-full ${c.swatch} hover:scale-110 transition cursor-pointer border border-black/20`}
                />
              ))}
              <div className="w-px h-4 bg-zinc-700 mx-0.5" />
              <button
                onClick={() => createHighlightFromSelection(activeColor, false, 'underline')}
                title="Underline"
                className="px-2 py-0.5 text-[11px] font-medium hover:bg-zinc-800 rounded inline-flex items-center gap-1 cursor-pointer"
              >
                <Underline className="w-3 h-3" />
                Underline
              </button>
              <button
                onClick={() => createHighlightFromSelection(activeColor, true, 'highlight')}
                className="px-2 py-0.5 text-[11px] font-medium hover:bg-zinc-800 rounded inline-flex items-center gap-1 cursor-pointer"
              >
                <MessageSquare className="w-3 h-3" />
                Note
              </button>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(selPopup.text);
                  window.getSelection()?.removeAllRanges();
                  setSelPopup(null);
                }}
                className="px-2 py-0.5 text-[11px] text-zinc-300 hover:text-white hover:bg-zinc-800 rounded cursor-pointer"
              >
                Copy
              </button>
            </div>
          )}
        </div>

        {/* Right: Collapsible Annotations, Atomic Notes & Citation Sidebar */}
        {showRightPanel && (
        <aside className="w-88 shrink-0 border-l border-zinc-200 bg-white flex flex-col select-text">
          <div className="px-5 border-b border-zinc-200 flex items-center gap-5 shrink-0">
            <button
              onClick={() => setSideTab('notes')}
              className={`py-2.5 text-xs font-medium border-b-2 -mb-px transition cursor-pointer flex items-center gap-1.5 ${
                sideTab === 'notes'
                  ? 'border-blue-600 text-zinc-950 font-semibold'
                  : 'border-transparent text-zinc-500 hover:text-zinc-900'
              }`}
            >
              Highlights & Notes
              <span className="text-[11px] font-normal text-zinc-400 tabular-nums">
                {highlights.length}
              </span>
            </button>
            <button
              onClick={() => setSideTab('summary')}
              className={`py-2.5 text-xs font-medium border-b-2 -mb-px transition cursor-pointer ${
                sideTab === 'summary'
                  ? 'border-blue-600 text-zinc-950 font-semibold'
                  : 'border-transparent text-zinc-500 hover:text-zinc-900'
              }`}
            >
              Summary & BibTeX
            </button>
          </div>

          {sideTab === 'notes' ? (
            <>
              <div className="flex-1 overflow-y-auto px-5 py-3 divide-y divide-zinc-100">
                {sortedHighlights.length === 0 ? (
                  <div className="py-12 text-center text-xs text-zinc-400 space-y-1.5">
                    <p>Bôi đen bất kỳ đoạn văn nào trên PDF bên trái để <strong>Highlight</strong> hoặc gắn <strong>Note</strong>.</p>
                    <p>Hoặc ghi nhanh ý tổng quát ở khung bên dưới.</p>
                  </div>
                ) : (
                  sortedHighlights.map((hl) => {
                    const kindMeta = NOTE_KINDS[hl.kind] || NOTE_KINDS.highlight;
                    const isActive = activeHlId === hl.id;
                    const isEditingThis = editingCommentId === hl.id;

                    return (
                      <div
                        key={hl.id}
                        onClick={() => scrollToHighlight(hl)}
                        className={`py-3.5 space-y-1.5 group cursor-pointer rounded px-2 -mx-2 transition ${
                          isActive ? 'bg-blue-50/40' : 'hover:bg-zinc-50/80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 border border-zinc-200/80">
                              <span className={`w-1.5 h-1.5 rounded-full ${kindMeta.dot}`} />
                              {kindMeta.label}
                            </span>
                            <span className="text-[11px] font-mono text-blue-600">p.{hl.page}</span>
                          </div>

                          <div
                            className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {hl.kind === 'highlight' && (
                              <button
                                onClick={() => {
                                  setEditingCommentId(hl.id);
                                  setCommentDraft(hl.comment || '');
                                }}
                                className="p-1 text-zinc-400 hover:text-zinc-800 rounded cursor-pointer"
                                title="Add/edit comment"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              onClick={() => handleDeleteHighlight(hl.id)}
                              className="p-1 text-zinc-400 hover:text-red-600 rounded cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {hl.kind === 'highlight' ? (
                          <>
                            {hl.comment && !isEditingThis && (
                              <p className="text-[13px] font-medium text-zinc-950 leading-snug">
                                {hl.comment}
                              </p>
                            )}
                            <blockquote
                              style={{
                                borderLeftColor:
                                  hl.color === 'sky'
                                    ? '#38bdf8'
                                    : hl.color === 'emerald'
                                    ? '#4ade80'
                                    : hl.color === 'rose'
                                    ? '#fb7185'
                                    : '#facc15',
                              }}
                              className="text-xs text-zinc-600 border-l-3 pl-2.5 py-0.5 leading-relaxed"
                            >
                              “{hl.text}”
                            </blockquote>
                          </>
                        ) : (
                          <p className="text-[13px] text-zinc-900 leading-relaxed">{hl.text}</p>
                        )}

                        {isEditingThis && (
                          <div
                            className="pt-1 space-y-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <textarea
                              rows={2}
                              autoFocus
                              value={commentDraft}
                              onChange={(e) => setCommentDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                                  handleSaveComment(hl.id);
                                } else if (e.key === 'Escape') {
                                  setEditingCommentId(null);
                                }
                              }}
                              placeholder="Ghi chú của bạn cho đoạn highlight này... (⌘Enter để lưu)"
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-blue-500 rounded-md focus:outline-none"
                            />
                            <div className="flex justify-end gap-1.5">
                              <button
                                onClick={() => setEditingCommentId(null)}
                                className="h-6 px-2 text-[11px] text-zinc-500 cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                onClick={() => handleSaveComment(hl.id)}
                                className="h-6 px-2.5 text-[11px] font-medium bg-blue-600 text-white rounded cursor-pointer"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Pinned Bottom Quick Note Input */}
              <form
                onSubmit={handleAddStandaloneNote}
                className="p-3.5 border-t border-zinc-200 bg-zinc-50/70 space-y-2 shrink-0"
              >
                <div className="flex items-center justify-between">
                  <select
                    value={noteKind}
                    onChange={(e) => setNoteKind(e.target.value)}
                    className="h-7 px-2 text-xs bg-white border border-zinc-300 rounded-md text-zinc-800 focus:outline-none focus:border-blue-600"
                  >
                    <option value="idea">Key Idea</option>
                    <option value="evidence">Evidence</option>
                    <option value="gap">Gap / Limit</option>
                    <option value="thought">My Thought</option>
                  </select>
                  <span className="text-[11px] font-mono text-zinc-400">Page {currentPage}</span>
                </div>
                <div className="flex gap-1.5">
                  <input
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Ghi nhanh một ý cho trang này... (Enter)"
                    className="flex-1 h-8 px-2.5 text-xs bg-white border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="submit"
                    className="h-8 px-3 inline-flex items-center gap-1 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
              </form>
            </>
          ) : (
            /* Summary & BibTeX Tab */
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">CiteKey</label>
                <input
                  value={citeKey}
                  onChange={(e) => {
                    setCiteKey(e.target.value);
                    setDirtySummary(true);
                  }}
                  className="w-full h-8 px-2.5 text-xs font-mono border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Core Idea & Method
                </label>
                <textarea
                  rows={4}
                  value={summary}
                  onChange={(e) => {
                    setSummary(e.target.value);
                    setDirtySummary(true);
                  }}
                  placeholder="Tóm tắt bài toán và đóng góp chính của paper..."
                  className="w-full px-3 py-2 text-xs leading-relaxed border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Limitations / Research Gap
                </label>
                <textarea
                  rows={3}
                  value={limitations}
                  onChange={(e) => {
                    setLimitations(e.target.value);
                    setDirtySummary(true);
                  }}
                  placeholder="Hạn chế hoặc khoảng trống nghiên cứu..."
                  className="w-full px-3 py-2 text-xs leading-relaxed border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                />
              </div>

              {dirtySummary && (
                <button
                  onClick={handleSaveSummaryAndCite}
                  className="w-full h-8 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md cursor-pointer"
                >
                  Save Changes
                </button>
              )}

              <div className="pt-3 border-t border-zinc-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-700">BibTeX Citation</span>
                  <button
                    onClick={() => copyText(bibtexPreview, 'bib')}
                    className="h-7 px-2.5 inline-flex items-center gap-1 rounded text-[11px] font-medium bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    {copiedMode === 'bib' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedMode === 'bib' ? 'Copied!' : 'Copy BibTeX'}
                  </button>
                </div>
                <pre className="p-3 rounded-md bg-zinc-950 text-zinc-100 text-[11px] font-mono overflow-x-auto leading-relaxed">
                  {bibtexPreview}
                </pre>
              </div>
            </div>
          )}
        </aside>
        )}
      </div>
    </div>
  );
};
