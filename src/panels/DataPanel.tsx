import { ArrowRight, FileSpreadsheet, Loader2, FolderOpen, Lock, Trash2 } from 'lucide-react';
import Notice from '../components/Notice';
import { cellText, formatCount, plural } from '../data/format';
import { DEMO_NAME } from '../data/demo';
import type { Workspace } from '../hooks/useWorkspace';
import { isRightToLeft } from '../data/names';

const ENCODINGS = [
  ['utf-8', 'Unicode (UTF-8)'],
  ['utf-16le', 'Unicode (UTF-16)'],
  ['windows-1252', 'Western European (Windows-1252)'],
  ['windows-1250', 'Central European (Windows-1250)'],
  ['windows-1251', 'Cyrillic (Windows-1251)'],
  ['windows-1253', 'Greek (Windows-1253)'],
  ['windows-1254', 'Turkish (Windows-1254)'],
  ['windows-1255', 'Hebrew (Windows-1255)'],
  ['windows-1256', 'Arabic (Windows-1256)'],
  ['shift_jis', 'Japanese (Shift JIS)'],
  ['gb18030', 'Chinese (GB 18030)'],
  ['euc-kr', 'Korean (EUC-KR)'],
];

type Props = {
  workspace: Workspace;
  onOpenFile: () => void;
  onNext: () => void;
  onHelp: () => void;
};

export default function DataPanel({ workspace, onOpenFile, onNext, onHelp }: Props) {
  const { dataset, importing, error, reopen, cancelImport, loadDemo, clear } = workspace;
  const { sheets, sheet, encoding } = dataset?.source ?? {};
  return (
    <>
      {importing ? (
        <div className="importing group" role="status">
          <Loader2 size={18} className="spin" aria-hidden />
          <span>Reading {importing}</span>
          <button className="button small" onClick={cancelImport}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="open-file">
          <button className="button primary wide" onClick={onOpenFile}>
            <FolderOpen size={16} aria-hidden /> {dataset ? 'Open another file' : 'Open a file'}
          </button>
          <p className="hint">
            CSV or Excel, or drop it anywhere on this page.{' '}
            <button className="link inline" onClick={onHelp}>
              Which data works?
            </button>
          </p>
        </div>
      )}
      {error && <Notice tone="error">{error}</Notice>}

      {dataset ? (
        <>
          <div className="file-card group">
            <FileSpreadsheet size={18} aria-hidden />
            <div>
              <strong title={dataset.name}>{dataset.name}</strong>
              <span>
                {plural(dataset.rows.length, 'row')}, {plural(dataset.headers.length, 'column')}
              </span>
            </div>
            <button className="icon-button" onClick={clear} title="Remove dataset">
              <Trash2 size={16} aria-label="Remove dataset" />
            </button>
          </div>
          {dataset.isDemo && (
            <p className="hint">
              Invented records for trying out the app. The counts, dates and survey points are not
              real observations. A few rows contain deliberate mistakes.
            </p>
          )}
          {dataset.notices.map((notice) => (
            <Notice key={notice} tone="warning">
              {notice}
            </Notice>
          ))}
          {sheets && sheets.length > 1 && (
            <label className="field row group">
              <span>Sheet</span>
              <select value={sheet} onChange={(e) => reopen({ sheet: e.target.value })}>
                {sheets.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          )}
          {!dataset.isDemo && dataset.source.kind === 'csv' && (
            <label className="field row group">
              <span>Text encoding</span>
              <select value={encoding} onChange={(e) => reopen({ encoding: e.target.value })}>
                {ENCODINGS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
                {!ENCODINGS.some(([value]) => value === encoding) && (
                  <option value={encoding}>{encoding}</option>
                )}
              </select>
            </label>
          )}
          <h3>Preview</h3>
          <div
            className="table-scroll"
            dir={isRightToLeft(dataset.headers.join(' ')) ? 'rtl' : 'ltr'}
            tabIndex={0}
            role="region"
            aria-label="Dataset preview"
          >
            <table>
              <thead>
                <tr>
                  {dataset.headers.map((header) => (
                    <th key={header}>
                      <bdi>{header}</bdi>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dataset.rows.slice(0, 5).map((row, index) => (
                  <tr key={index}>
                    {dataset.headers.map((header) => (
                      <td key={header}>
                        <bdi>{cellText(row[header])}</bdi>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {dataset.rows.length > 5 && (
            <p className="hint">First 5 of {formatCount(dataset.rows.length)} rows.</p>
          )}
          <button className="button wide" onClick={onNext}>
            Check columns <ArrowRight size={16} aria-hidden />
          </button>
        </>
      ) : null}
      {dataset && !dataset.isDemo && (
        <button className="link" onClick={loadDemo}>
          Go back to the demo ({DEMO_NAME.toLowerCase()})
        </button>
      )}
      <p className="privacy">
        <Lock size={14} aria-hidden />
        Your file is read in this browser and is never uploaded.
      </p>
    </>
  );
}
