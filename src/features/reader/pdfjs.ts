import type * as Pdfjs from 'pdfjs-dist';

export type PdfDocument = Pdfjs.PDFDocumentProxy;
export type PdfPage = Pdfjs.PDFPageProxy;
export type PdfRenderTask = Pdfjs.RenderTask;

let library: Promise<typeof Pdfjs> | null = null;

/** pdf.js and its worker: fetched the first time a PDF is opened, never before. */
function loadLibrary(): Promise<typeof Pdfjs> {
  library ??= Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]).then(([pdfjs, worker]) => {
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs;
  });
  return library;
}

/**
 * Opens a PDF held in memory. pdf.js hands the bytes over to its worker, so
 * it gets a copy. No WebAssembly and no rendering worker: the site's content
 * policy lets neither run, and a book set in type needs neither.
 */
export async function openPdf(bytes: Uint8Array): Promise<PdfDocument> {
  const pdfjs = await loadLibrary();
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    useWasm: false,
    disableWorkerRendering: true,
  });
  return task.promise;
}

/** Lets go of an opened PDF: its worker and everything it drew. */
export async function closePdf(document: PdfDocument): Promise<void> {
  try {
    await document.loadingTask.destroy();
  } catch {
    // Already closed.
  }
}

/** How many pages a file has. Fails when it is not a PDF that opens (damaged, or locked). */
export async function countPages(bytes: Uint8Array): Promise<number> {
  const document = await openPdf(bytes);
  const pages = document.numPages;
  await closePdf(document);
  return pages;
}
