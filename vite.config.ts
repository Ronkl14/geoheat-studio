import { defineConfig } from 'vite';

export default defineConfig({
  // Only used inside the worker. Without this, the development server discovers them during the
  // first import and reloads the page in the middle of it.
  optimizeDeps: { include: ['papaparse', 'read-excel-file/universal-single-thread'] },
});
