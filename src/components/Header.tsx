import { useEffect, useRef, useState } from 'react';
import { ChevronDown, CircleHelp, Download, Github } from 'lucide-react';

export type ExportAction = { label: string; detail: string; disabled: boolean; run: () => void };
type Props = { actions: ExportAction[]; onHelp: () => void };

export default function Header({ actions, onHelp }: Props) {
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
        <img src="/favicon.svg" alt="" width="26" height="26" />
        <h1>GeoHeat Studio</h1>
        <p>Turn a spreadsheet into a map</p>
      </div>
      <nav aria-label="Application">
        <a
          className="button quiet"
          href="https://github.com/Ronkl14/geoheat-studio"
          target="_blank"
          rel="noreferrer"
        >
          <Github size={16} aria-hidden /> <span>Source code</span>
        </a>
        <button className="button quiet" onClick={onHelp}>
          <CircleHelp size={16} aria-hidden /> <span>Help</span>
        </button>
        <div className="menu" ref={menu}>
          <button
            ref={trigger}
            className="button primary"
            aria-expanded={open}
            aria-controls="export-menu"
            onClick={() => setOpen(!open)}
          >
            <Download size={16} aria-hidden /> Export <ChevronDown size={14} aria-hidden />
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
      </nav>
    </header>
  );
}
