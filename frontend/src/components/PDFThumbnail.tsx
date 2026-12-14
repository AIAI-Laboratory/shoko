import React, { useEffect, useRef, useState } from 'react';
import { fetchPDFBytes, loadPDFJS, type pdfjsLib } from '../utils/pdfLoader';

interface Props {
  pdfFile: string;
  onClick: () => void;
}

export const PDFThumbnail: React.FC<Props> = ({ pdfFile, onClick }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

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
        const page = await doc.getPage(1);
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;

        const targetWidth = 264;
        const baseViewport = page.getViewport({ scale: 1 });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const scale = (targetWidth / baseViewport.width) * dpr;
        const viewport = page.getViewport({ scale });

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${targetWidth}px`;
        canvas.style.height = `${Math.floor((viewport.height / viewport.width) * targetWidth)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        renderTask = page.render({ canvasContext: ctx, viewport, canvas });
        await renderTask.promise;
        if (!cancelled) setStatus('ready');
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
        <canvas
          ref={canvasRef}
          className={`block mx-auto max-w-full h-auto ${status === 'ready' ? 'opacity-100' : 'opacity-0 absolute'}`}
        />
      </div>
    </button>
  );
};
