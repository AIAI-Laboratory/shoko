import React, { useEffect, useState } from 'react';
import { fetchPDFBytes, loadPDFJS, type pdfjsLib } from '../utils/pdfLoader';

interface Props {
  pdfFile: string;
  onClick: () => void;
}

interface CachedThumb {
  dataUrl: string;
  width: number;
  height: number;
}

const MAX_THUMB_CACHE = 80;
const thumbCache = new Map<string, CachedThumb>();

function getCachedThumb(pdfFile: string): CachedThumb | undefined {
  const hit = thumbCache.get(pdfFile);
  if (!hit) return undefined;
  // Refresh LRU order
  thumbCache.delete(pdfFile);
  thumbCache.set(pdfFile, hit);
  return hit;
}

function setCachedThumb(pdfFile: string, thumb: CachedThumb) {
  if (thumbCache.has(pdfFile)) {
    thumbCache.delete(pdfFile);
  } else if (thumbCache.size >= MAX_THUMB_CACHE) {
    const oldest = thumbCache.keys().next().value;
    if (oldest !== undefined) thumbCache.delete(oldest);
  }
  thumbCache.set(pdfFile, thumb);
}

export const PDFThumbnail: React.FC<Props> = React.memo(({ pdfFile, onClick }) => {
  const cached = getCachedThumb(pdfFile);
  const [thumb, setThumb] = useState<CachedThumb | null>(cached ?? null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(cached ? 'ready' : 'loading');

  useEffect(() => {
    const existing = getCachedThumb(pdfFile);
    if (existing) {
      setThumb(existing);
      setStatus('ready');
      return;
    }

    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    setThumb(null);
    setStatus('loading');
    const controller = new AbortController();

    Promise.all([fetchPDFBytes(pdfFile, undefined, controller.signal), loadPDFJS()])
      .then(([data, pdfjs]) => {
        if (cancelled) return;
        loadingTask = pdfjs.getDocument({ data });
        return loadingTask.promise;
      })
      .then(async (doc) => {
        if (cancelled || !doc) return;
        try {
          const page = await doc.getPage(1);
          if (cancelled) return;

          const targetWidth = 264;
          const baseViewport = page.getViewport({ scale: 1 });
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const scale = (targetWidth / baseViewport.width) * dpr;
          const viewport = page.getViewport({ scale });

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          const ctx = canvas.getContext('2d');
          if (!ctx) return;

          renderTask = page.render({ canvasContext: ctx, viewport, canvas });
          await renderTask.promise;
          if (cancelled) return;

          const displayHeight = Math.floor((viewport.height / viewport.width) * targetWidth);
          const dataUrl = canvas.toDataURL('image/webp', 0.85);
          const entry: CachedThumb = { dataUrl, width: targetWidth, height: displayHeight };
          setCachedThumb(pdfFile, entry);
          setThumb(entry);
          setStatus('ready');
        } finally {
          // Immediately free the full parsed PDFDocumentProxy memory after rendering page 1.
          try {
            await doc.cleanup();
            await loadingTask?.destroy();
          } catch {}
        }
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });

    return () => {
      controller.abort();
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {}
      try {
        loadingTask?.destroy();
      } catch {}
    };
  }, [pdfFile]);

  return (
    <button
      type="button"
      onClick={onClick}
      title="Click to open Full Text PDF"
      className="w-full flex flex-col items-center bg-zinc-100/70 hover:bg-zinc-100 rounded-md p-2 border border-zinc-200/80 transition cursor-pointer group"
    >
      <div className="relative bg-white rounded shadow-xs border border-zinc-200/90 overflow-hidden min-h-[160px] w-full flex items-center justify-center">
        {status === 'loading' && (
          <div className="text-[11px] text-zinc-400 py-14">Rendering preview...</div>
        )}
        {status === 'error' && (
          <div className="text-[11px] text-zinc-400 py-14">Preview unavailable</div>
        )}
        {status === 'ready' && thumb && (
          <img
            src={thumb.dataUrl}
            alt="PDF page 1 preview"
            style={{ width: thumb.width, height: thumb.height }}
            className="block mx-auto max-w-full h-auto"
          />
        )}
      </div>
    </button>
  );
});
