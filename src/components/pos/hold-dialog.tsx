'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';

/** Đặt tên gợi nhớ cho đơn trả sau (hoặc đổi tên đơn đang mở). */
export function HoldDialog({
  title,
  hint,
  initial = '',
  confirmText,
  busy,
  onClose,
  onConfirm,
}: {
  title: string;
  hint: string;
  initial?: string;
  confirmText: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: (label: string) => void;
}) {
  const [label, setLabel] = useState(initial);
  const [tables, setTables] = useState<string[]>([]);
  useEffect(() => {
    let on = true;
    api
      .getTables()
      .then((t) => on && setTables(t.slice(0, 24).map((x) => x.displayName || `Bàn ${x.tableNumber}`)))
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-sm space-y-3 rounded-2xl bg-card p-5"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(label.trim());
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">{title}</h2>
            <p className="text-sm text-muted-foreground">{hint}</p>
          </div>
          <button type="button" aria-label="Đóng" onClick={onClose} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted">
            <X className="h-5 w-5" />
          </button>
        </div>
        <input
          autoFocus
          value={label}
          maxLength={60}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Ví dụ: Bàn 4, Chị Lan áo đỏ"
          aria-label="Tên gợi nhớ"
          className="h-12 w-full rounded-lg border bg-background px-3 outline-none focus:border-accent"
        />
        {tables.length > 0 && (
          <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto">
            {tables.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={label === t}
                onClick={() => setLabel(t)}
                className={`rounded-lg border px-3 py-2 text-sm font-medium ${label === t ? 'border-accent bg-accent/10' : 'hover:bg-muted'}`}
              >
                {t}
              </button>
            ))}
          </div>
        )}
        <Button type="submit" size="lg" variant="accent" className="w-full" disabled={busy}>
          {confirmText}
        </Button>
      </form>
    </div>
  );
}
