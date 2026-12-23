import Papa from 'papaparse';
import demoText from '../demo.csv?raw';
import type { Dataset, RawRow } from './types.ts';

export { demoText };
export const DEMO_NAME = 'Synthetic bird survey';

export function createDemoDataset(id: number): Dataset {
  const { data, meta } = Papa.parse<RawRow>(demoText, { header: true, skipEmptyLines: true });
  return {
    id,
    name: DEMO_NAME,
    isDemo: true,
    headers: meta.fields ?? [],
    rows: data,
    rowNumbers: data.map((_, index) => index + 2),
    notices: [],
    source: { kind: 'csv', encoding: 'utf-8' },
  };
}
