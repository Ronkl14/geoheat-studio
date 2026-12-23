import { Minus, Plus, Scan, Table2 } from 'lucide-react';

type Props = {
  canFit: boolean;
  hasData: boolean;
  tableOpen: boolean;
  onZoom: (step: number) => void;
  onFit: () => void;
  onToggleTable: () => void;
};

export default function MapControls(props: Props) {
  const { canFit, hasData, tableOpen, onZoom, onFit, onToggleTable } = props;
  return (
    <div className="map-controls" role="group" aria-label="Map controls">
      <div className="control-stack">
        <button title="Zoom in" aria-label="Zoom in" onClick={() => onZoom(1)}>
          <Plus size={18} aria-hidden />
        </button>
        <button title="Zoom out" aria-label="Zoom out" onClick={() => onZoom(-1)}>
          <Minus size={18} aria-hidden />
        </button>
      </div>
      {hasData && (
        <div className="control-stack">
          <button title="Fit to data" aria-label="Fit to data" disabled={!canFit} onClick={onFit}>
            <Scan size={17} aria-hidden />
          </button>
          <button
            title={tableOpen ? 'Hide table' : 'Show table'}
            aria-label="Table"
            aria-pressed={tableOpen}
            onClick={onToggleTable}
          >
            <Table2 size={17} aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
