import type { KeyboardEvent, ReactNode } from 'react';

type Props<T extends string> = {
  label: string;
  /** Prefix for element ids; the panel must use `${id}-panel`. */
  id: string;
  tabs: readonly { name: T; title: string; badge?: ReactNode }[];
  active: T;
  onSelect: (name: T) => void;
};

export default function Tabs<T extends string>({ label, id, tabs, active, onSelect }: Props<T>) {
  const onKeyDown = (event: KeyboardEvent) => {
    const index = tabs.findIndex(({ name }) => name === active);
    const target = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    onSelect(tabs[target].name);
    document.getElementById(`${id}-${tabs[target].name}`)?.focus();
  };
  return (
    <div className="tabs" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {tabs.map(({ name, title, badge }) => (
        <button
          key={name}
          id={`${id}-${name}`}
          role="tab"
          aria-selected={active === name}
          aria-controls={`${id}-panel`}
          tabIndex={active === name ? 0 : -1}
          onClick={() => onSelect(name)}
        >
          {title}
          {badge}
        </button>
      ))}
    </div>
  );
}
