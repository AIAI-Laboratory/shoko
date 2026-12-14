import { useCallback, useEffect, useRef, useState } from 'react';
import { loadPDFJS, type pdfjsLib } from '../utils/pdfLoader';

export interface PageSize {
  width: number;
  height: number;
}

const EMPTY_RENDER_WINDOW: ReadonlySet<number> = new Set();

export function usePDFViewport(
  pdfDoc: pdfjsLib.PDFDocumentProxy | undefined,
  active: boolean,
  setCurrentPage: (page: number) => void,
) {
  const numPages = pdfDoc?.numPages ?? 0;
  const [renderWindow, setRenderWindow] = useState(EMPTY_RENDER_WINDOW);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageElsRef = useRef(new Map<number, HTMLDivElement>());
  const scrollFrameRef = useRef<number | null>(null);

  const registerPageEl = useCallback((pageNum: number, el: HTMLDivElement | null) => {
    if (el) pageElsRef.current.set(pageNum, el);
    else pageElsRef.current.delete(pageNum);
  }, []);

  useEffect(() => {
    setRenderWindow(EMPTY_RENDER_WINDOW);
    const scroller = scrollContainerRef.current;
    if (!active || !pdfDoc || !scroller) return;

    let observing = true;
    const observer = new IntersectionObserver((entries) => {
      if (!observing) return;
      setRenderWindow((previous) => {
        const next = new Set(previous);
        let changed = false;
        for (const entry of entries) {
          const pageNum = Number((entry.target as HTMLElement).dataset.pageNumber);
          if (entry.isIntersecting === next.has(pageNum)) continue;
          changed = true;
          if (entry.isIntersecting) next.add(pageNum);
          else next.delete(pageNum);
        }
        return changed ? next : previous;
      });
    }, { root: scroller, rootMargin: '480px 0px' });

    for (const page of pageElsRef.current.values()) observer.observe(page);
    return () => {
      observing = false;
      observer.disconnect();
    };
  }, [active, pdfDoc]);

  useEffect(() => () => {
    if (scrollFrameRef.current !== null) {
      cancelAnimationFrame(scrollFrameRef.current);
      scrollFrameRef.current = null;
    }
  }, [active, pdfDoc]);

  const trackScroll = () => {
    const scroller = scrollContainerRef.current;
    if (!active || !scroller || numPages === 0 || scrollFrameRef.current !== null) return;

    scrollFrameRef.current = requestAnimationFrame(() => {
      scrollFrameRef.current = null;
      const target = scroller.scrollTop + scroller.clientHeight * 0.35;
      // Page placeholders stay in document order, including pages outside the render window.
      let first = 1;
      let last = numPages;
      while (first < last) {
        const mid = Math.floor((first + last) / 2);
        const page = pageElsRef.current.get(mid);
        if (!page) return;
        if (page.offsetTop + page.clientHeight < target) first = mid + 1;
        else last = mid;
      }
      setCurrentPage(first);
    });
  };

  return { scrollContainerRef, pageElsRef, registerPageEl, renderWindow, trackScroll };
}

export function usePDFPage(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNum: number,
  firstPageSize: PageSize,
  scale: number,
  renderPage: boolean,
  registerPageEl: (page: number, el: HTMLDivElement | null) => void,
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const renderedPageRef = useRef<pdfjsLib.PDFPageProxy | null>(null);
  const [measuredSize, setMeasuredSize] = useState<PageSize | null>(null);
  const pageSize = measuredSize ?? firstPageSize;

  const attachPage = useCallback((el: HTMLDivElement | null) => {
    containerRef.current = el;
    registerPageEl(pageNum, el);
  }, [pageNum, registerPageEl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const textDiv = textLayerRef.current;
    if (!renderPage || !canvas || !textDiv) return;

    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;
    let textLayerInstance: pdfjsLib.TextLayer | null = null;

    Promise.all([pdfDoc.getPage(pageNum), loadPDFJS()]).then(async ([page, pdfjs]) => {
      if (cancelled) return;
      renderedPageRef.current = page;
      const base = page.getViewport({ scale: 1 });
      setMeasuredSize((prev) => {
        if (base.width === firstPageSize.width && base.height === firstPageSize.height) return null;
        if (prev?.width === base.width && prev.height === base.height) return prev;
        return { width: base.width, height: base.height };
      });
      const viewport = page.getViewport({ scale });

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

      await renderTask.promise;
      if (cancelled) return;

      textDiv.style.setProperty('--total-scale-factor', String(viewport.scale));
      textDiv.style.setProperty('--scale-factor', String(viewport.scale));
      textDiv.style.setProperty('--scale-round-x', '1px');
      textDiv.style.setProperty('--scale-round-y', '1px');
      textLayerInstance = new pdfjs.TextLayer({
        textContentSource: page.streamTextContent(),
        container: textDiv,
        viewport,
      });
      await textLayerInstance.render();
      if (!cancelled) {
        // Keep text selection stable when dragging across line gaps.
        const endOfContent = document.createElement('div');
        endOfContent.className = 'endOfContent';
        textDiv.appendChild(endOfContent);
      }
    }).catch((error) => {
      if (!cancelled) console.warn(`Unable to render PDF page ${pageNum}`, error);
    });

    return () => {
      cancelled = true;
      renderTask?.cancel();
      textLayerInstance?.cancel();
      canvas.width = 0;
      canvas.height = 0;
      textDiv.replaceChildren();
    };
  }, [pdfDoc, pageNum, firstPageSize, scale, renderPage]);

  useEffect(() => {
    if (!renderPage) return;
    return () => {
      renderedPageRef.current?.cleanup();
      renderedPageRef.current = null;
    };
  }, [renderPage]);

  return { attachPage, containerRef, canvasRef, textLayerRef, pageSize };
}
