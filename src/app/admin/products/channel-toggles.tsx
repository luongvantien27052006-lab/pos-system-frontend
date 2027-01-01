'use client';

import { cn } from '@/lib/utils';

/** 2 công tắc: món đang bán tại quầy / trên App. Tắt cả hai = ngừng bán. */
export function ChannelToggles({
  name,
  pos,
  app,
  busy,
  onChange,
}: {
  name: string;
  pos: boolean;
  app: boolean;
  busy: boolean;
  onChange: (c: { pos?: boolean; app?: boolean }) => void;
}) {
  const items = [
    { key: 'pos' as const, label: 'Tại quầy', on: pos },
    { key: 'app' as const, label: 'App', on: app },
  ];
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-0">
      {items.map((i) => (
        <button
          key={i.key}
          type="button"
          role="switch"
          aria-checked={i.on}
          aria-label={`Bán ${name} ${i.key === 'pos' ? 'tại quầy' : 'trên App'}`}
          disabled={busy}
          onClick={() => onChange({ [i.key]: !i.on })}
          className="inline-flex min-h-[36px] items-center gap-2 text-sm font-medium disabled:opacity-60"
        >
          <span
            aria-hidden
            className={cn(
              'relative h-5 w-9 shrink-0 rounded-full transition-colors',
              i.on ? 'bg-success' : 'bg-muted-foreground/40',
            )}
          >
            <span
              className={cn(
                'absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform',
                i.on && 'translate-x-4',
              )}
            />
          </span>
          <span className={i.on ? '' : 'text-muted-foreground'}>{i.label}</span>
        </button>
      ))}
    </div>
  );
}
