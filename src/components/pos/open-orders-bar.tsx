'use client';

import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import type { OpenOrder } from '@/types';
import { formatVnd } from '@/lib/format';
import { minutesSince, orderName } from '@/lib/open-orders';
import { cn } from '@/lib/utils';

function badge(o: OpenOrder): { text: string; cls: string } | null {
  if (o.status === 'PENDING_CASH') return { text: 'Thu tiền mặt', cls: 'bg-warning text-warning-foreground' };
  if (o.received > 0)
    return { text: `Thiếu ${formatVnd(Math.max(0, o.total - o.received))}`, cls: 'bg-destructive text-destructive-foreground' };
  if (o.qrPrinted) return { text: 'Chờ chuyển khoản', cls: 'bg-info text-info-foreground' };
  if (o.unsentCount > 0) return { text: 'Chưa gửi pha chế', cls: 'bg-muted text-foreground' };
  return null;
}

/** Thanh các đơn chưa trả tiền: bấm để mở lại, gọi thêm, tách hoặc tính tiền. */
export function OpenOrdersBar({
  orders,
  activeId,
  draftCount,
  onSelect,
  onNew,
}: {
  orders: OpenOrder[];
  activeId: number | null;
  /** Số ly trong đơn mới đang chọn dở. */
  draftCount: number;
  onSelect: (id: number) => void;
  onNew: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  return (
    <nav aria-label="Đơn đang mở" className="flex items-stretch gap-2 overflow-x-auto border-b bg-card px-3 py-2">
      <button
        type="button"
        aria-pressed={activeId === null}
        onClick={onNew}
        className={cn(
          'flex min-h-[52px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold',
          activeId === null ? 'border-accent bg-accent text-accent-foreground' : 'bg-background hover:bg-muted',
        )}
      >
        <Plus className="h-4 w-4" /> Đơn mới{draftCount > 0 && ` (${draftCount} ly)`}
      </button>
      {orders.length === 0 && (
        <p className="self-center text-sm text-muted-foreground">Chưa có đơn nào chờ trả tiền.</p>
      )}
      {orders.map((o) => {
        const b = badge(o);
        const on = o.id === activeId;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            title={o.summary}
            onClick={() => onSelect(o.id)}
            className={cn(
              'min-h-[52px] max-w-[230px] shrink-0 rounded-xl border px-3 py-1.5 text-left',
              on ? 'border-accent bg-accent/10 ring-1 ring-accent' : 'bg-background hover:bg-muted',
            )}
          >
            <span className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold">{orderName(o)}</span>
              {b && (
                <span className={cn('shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold', b.cls)}>
                  {b.text}
                </span>
              )}
            </span>
            <span className="block whitespace-nowrap text-xs text-muted-foreground">
              <span className="font-semibold tabular text-foreground">{formatVnd(o.total)}</span> · {o.itemCount} ly ·{' '}
              {minutesSince(o.createdAt, now)}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
