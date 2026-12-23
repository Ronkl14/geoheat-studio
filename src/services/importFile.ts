import type { ImportOptions, ParsedFile } from './fileParsing.ts';

export type ParseResponse = { ok: true; result: ParsedFile } | { ok: false; message: string };

/** Parses off the main thread so that large files do not freeze the page and can be cancelled. */
export function importFile(
  file: File,
  options: ImportOptions,
  signal: AbortSignal,
): Promise<ParsedFile> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./parse.worker.ts', import.meta.url), { type: 'module' });
    const finish = (action: () => void) => {
      worker.terminate();
      signal.removeEventListener('abort', cancel);
      action();
    };
    const cancel = () => finish(() => reject(new DOMException('Import cancelled', 'AbortError')));
    signal.addEventListener('abort', cancel);
    worker.onmessage = ({ data }: MessageEvent<ParseResponse>) =>
      finish(() => (data.ok ? resolve(data.result) : reject(new Error(data.message))));
    // Without a message, the worker itself failed to load, which says nothing about the file.
    worker.onerror = ({ message }) =>
      finish(() =>
        reject(
          new Error(
            message
              ? 'The file could not be read.'
              : 'The import could not start. Check your connection and try again.',
          ),
        ),
      );
    if (signal.aborted) cancel();
    else worker.postMessage({ file, options });
  });
}
