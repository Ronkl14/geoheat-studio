import { ImportError, parseDataFile, type ImportOptions } from './fileParsing.ts';
import type { ParseResponse } from './importFile.ts';

self.onmessage = async (event: MessageEvent<{ file: File; options: ImportOptions }>) => {
  let response: ParseResponse;
  try {
    response = { ok: true, result: await parseDataFile(event.data.file, event.data.options) };
  } catch (error) {
    if (!(error instanceof ImportError)) console.error(error);
    response = {
      ok: false,
      message: error instanceof ImportError ? error.message : 'The file could not be read.',
    };
  }
  self.postMessage(response);
};
