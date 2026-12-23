import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, CircleHelp, PanelLeft, PanelRight, Share } from 'lucide-react';

export type ExportAction = { label: string; detail: string; disabled: boolean; run: () => void };
type Props = {
  actions: ExportAction[];
  /** Name and size of the open dataset. */
  title: ReactNode;
  leftOpen: boolean;
  /** Undefined while there is nothing to explore. */
  rightOpen: boolean | undefined;
  onToggle: (side: 'left' | 'right') => void;
  onHelp: () => void;
};

export default function Header({ actions, title, leftOpen, rightOpen, onToggle, onHelp }: Props) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <header className="topbar">
      <div className="brand">
        <button
          className="icon-button panel-toggle"
          title={leftOpen ? 'Hide data panel' : 'Show data panel'}
          aria-label="Data panel"
          aria-pressed={leftOpen}
          onClick={() => onToggle('left')}
        >
          <PanelLeft size={18} aria-hidden />
        </button>
        <img src="/favicon.svg" alt="" width="24" height="24" />
        <h1>GeoHeat Studio</h1>
      </div>
      <div className="document">{title}</div>
      <nav aria-label="Application">
        <button className="icon-button" title="Help" aria-label="Help" onClick={onHelp}>
          <CircleHelp size={18} aria-hidden />
        </button>
        <div className="menu" ref={menu}>
          <button
            ref={trigger}
            className="button"
            aria-expanded={open}
            aria-controls="export-menu"
            onClick={() => setOpen(!open)}
          >
            <Share size={15} aria-hidden /> Export <ChevronDown size={14} aria-hidden />
          </button>
          {open && (
            <div id="export-menu" className="menu-items">
              {actions.map(({ label, detail, disabled, run }) => (
                <button
                  key={label}
                  disabled={disabled}
                  onClick={() => {
                    setOpen(false);
                    run();
                  }}
                >
                  {label}
                  <small>{detail}</small>
                </button>
              ))}
            </div>
          )}
        </div>
        {rightOpen !== undefined && (
          <button
            className="icon-button panel-toggle"
            title={rightOpen ? 'Hide explore panel' : 'Show explore panel'}
            aria-label="Explore panel"
            aria-pressed={rightOpen}
            onClick={() => onToggle('right')}
          >
            <PanelRight size={18} aria-hidden />
          </button>
        )}
      </nav>
    </header>
  );
}
