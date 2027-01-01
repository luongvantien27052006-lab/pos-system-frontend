'use client';

import { useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { api } from '@/lib/api';
import type { OpenOrder, OrderSession } from '@/types';
import { formatVnd } from '@/lib/format';
import { newKey, orderName } from '@/lib/open-orders';
import { Button } from '@/components/ui/button';
import { QuantityStepper } from '@/components/ui/quantity-stepper';

/** Chọn số ly muốn tách ra khỏi đơn để tính tiền riêng. */
export function SplitDialog({
  session,
  others,
  onClose,
  onDone,
}: {
  session: OrderSession;
  /** Đơn đang mở khác có thể nhận món chuyển sang. */
  others: OpenOrder[];
  onClose: () => void;
  onDone: (r: { source: OrderSession; target: OrderSession }) => void;
}) {
  const [qty, setQty] = useState<Record<number, number>>({});
  const [target, setTarget] = useState<number | null>(null);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keyRef = useRef(newKey());

  const sum = useMemo(() => {
    let cups = 0;
    let money = 0;
    for (const l of session.lines) {
      const q = qty[l.id] ?? 0;
      cups += q;
      money += Math.round((l.lineTotal / l.quantity) * q);
    }
    return { cups, money };
  }, [qty, session.lines]);
  const allCups = session.lines.reduce((s, l) => s + l.quantity, 0);
  const goods = session.subtotal ?? session.lines.reduce((s, l) => s + l.lineTotal, 0);
  const all = sum.cups === allCups;

  const set = (id: number, q: number, max: number) => {
    keyRef.current = newKey();
    setQty((p) => ({ ...p, [id]: Math.min(max, q) }));
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.splitOpenOrder(session.id, {
        lines: session.lines
          .filter((l) => (qty[l.id] ?? 0) > 0)
          .map((l) => ({ itemId: l.id, quantity: qty[l.id] })),
        targetSessionId: target ?? undefined,
        label: target ? undefined : label.trim() || undefined,
        clientKey: keyRef.current,
      });
      onDone(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Có lỗi xảy ra, thử lại');
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Tách đơn ${orderName(session)}`}
        className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-2xl bg-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b p-4">
          <div>
            <h2 className="text-lg font-bold">Tách đơn {orderName(session)}</h2>
            <p className="text-sm text-muted-foreground">Chọn số ly khách muốn trả riêng.</p>
          </div>
          <button type="button" aria-label="Đóng" onClick={onClose} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted">
            <X className="h-5 w-5" />
          </button>
        </div>

        <ul className="min-h-0 flex-1 divide-y overflow-y-auto px-4">
          {session.lines.map((l) => {
            const q = qty[l.id] ?? 0;
            return (
              <li key={l.id} className="flex items-center gap-3 py-3">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => set(l.id, q === l.quantity ? 0 : l.quantity, l.quantity)}>
                  <span className="block font-medium">
                    {l.name} <span className="text-sm font-normal text-muted-foreground">× {l.quantity}</span>
                  </span>
                  {(l.toppings.length > 0 || l.note) && (
                    <span className="block text-xs text-muted-foreground">
                      {[...l.toppings.map((t) => `+ ${t.name}`), l.note].filter(Boolean).join(' · ')}
                    </span>
                  )}
                  <span className="text-sm tabular text-muted-foreground">{formatVnd(l.lineTotal / l.quantity)}/ly</span>
                </button>
                <QuantityStepper value={q} min={0} onChange={(v) => set(l.id, v, l.quantity)} />
              </li>
            );
          })}
        </ul>

        <div className="space-y-3 border-t p-4">
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Chuyển sang</span>
            <select
              value={target ?? ''}
              onChange={(e) => {
                keyRef.current = newKey();
                setTarget(e.target.value ? Number(e.target.value) : null);
              }}
              className="h-11 w-full rounded-lg border bg-background px-3 outline-none focus:border-accent"
            >
              <option value="">Đơn mới (tính tiền riêng)</option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>
                  Gộp vào {orderName(o)} · {formatVnd(o.total)}
                </option>
              ))}
            </select>
          </label>
          {!target && (
            <input
              value={label}
              maxLength={60}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Tên đơn mới, ví dụ: Chị Lan (không bắt buộc)"
              aria-label="Tên đơn mới"
              className="h-11 w-full rounded-lg border bg-background px-3 text-sm outline-none focus:border-accent"
            />
          )}
          <div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/60 p-3 text-sm">
            <div>
              <span className="text-muted-foreground">Tách ra ({sum.cups} ly)</span>
              <div className="text-lg font-bold tabular text-accent">{formatVnd(sum.money)}</div>
            </div>
            <div>
              <span className="text-muted-foreground">Còn lại ({allCups - sum.cups} ly)</span>
              <div className="text-lg font-bold tabular">{formatVnd(goods - sum.money)}</div>
            </div>
          </div>
          {((session.loyalty?.promoDiscount ?? 0) > 0 || (session.loyalty?.pointsDiscount ?? 0) > 0) && (
            <p className="text-xs text-muted-foreground">
              Tiền trên chưa trừ ưu đãi. Ưu đãi và điểm ở lại đơn gốc và được tính lại theo số món còn lại.
            </p>
          )}
          {session.qrPrinted && (
            <p className="text-sm font-medium text-destructive">
              Đơn này đã in mã QR theo số tiền cũ. Sau khi tách, hãy bấm Chuyển khoản để lấy mã mới cho khách.
            </p>
          )}
          {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
          <Button size="lg" variant="accent" className="w-full" disabled={busy || !sum.cups || (all && !target)} onClick={submit}>
            {all && !target ? 'Hãy để lại ít nhất 1 ly' : target ? 'Chuyển sang đơn đã chọn' : 'Tách ra đơn riêng'}
          </Button>
        </div>
      </div>
    </div>
  );
}
