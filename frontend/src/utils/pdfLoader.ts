export type * as pdfjsLib from 'pdfjs-dist';

let pdfModule: Promise<typeof import('pdfjs-dist')> | undefined;

export function loadPDFJS() {
  return pdfModule ??= import('pdfjs-dist').then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString();
    return pdfjs;
  }).catch((error) => {
    pdfModule = undefined;
    throw error;
  });
}

export async function fetchPDFBytes(pdfFile: string, cacheKey?: string, signal?: AbortSignal): Promise<Uint8Array> {
  const url = `/local-pdf/${encodeURIComponent(pdfFile)}${
    cacheKey ? `?t=${encodeURIComponent(cacheKey)}` : ''
  }`;
  const resp = await fetch(url, { signal });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} loading PDF`);
  }
  const buf = await resp.arrayBuffer();
  if (buf.byteLength === 0) {
    throw new Error('PDF file is empty');
  }
  return new Uint8Array(buf);
}
