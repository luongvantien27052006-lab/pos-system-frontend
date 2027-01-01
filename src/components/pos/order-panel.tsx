'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  ChefHat,
  Clock,
  Gift,
  Pencil,
  QrCode,
  Search,
  Split,
  Star,
  Ticket,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import { newKey, orderName } from '@/lib/open-orders';
import { type CartItem, cartTotal, toAddItems } from '@/lib/cart';
import {
  type LoyaltyLookup,
  type OpenOrder,
  type OrderLine,
  type OrderSession,
  type PosVoucher,
  type QrInfo,
} from '@/types';
import { formatNumber, formatVnd } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { HoldDialog } from './hold-dialog';
import { QrDialog } from './qr-dialog';
import { SplitDialog } from './split-dialog';

type Phase = 'entry' | 'confirming_cash';

const QUICK = [50000, 100000, 200000, 500000];

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : 'Có lỗi xảy ra, thử lại';
}

/** Gộp số lượng theo món (món đã lưu + món mới chọn) để tính khuyến mại / voucher. */
function itemQty(cart: CartItem[], lines: OrderLine[]) {
  const qty = new Map<number, number>();
  for (const l of lines) if (l.productId) qty.set(l.productId, (qty.get(l.productId) ?? 0) + l.quantity);
  for (const c of cart) qty.set(c.product.id, (qty.get(c.product.id) ?? 0) + c.quantity);
  return [...qty].map(([productId, quantity]) => ({ productId, quantity }));
}

/** Ví của khách + mã khách vừa đọc (không lặp). */
function mergeVouchers(r: { vouchers: PosVoucher[]; byCode: PosVoucher | null }) {
  const { vouchers, byCode } = r;
  return byCode && !vouchers.some((v) => v.id === byCode.id) ? [byCode, ...vouchers] : vouchers;
}

/** 1 dòng ưu đãi chọn được (KM hoặc voucher). */
function DealRow({
  icon,
  title,
  hint,
  amount,
  selected,
  disabled,
  onPick,
}: {
  icon: React.ReactNode;
  title: string;
  hint?: string;
  amount: number;
  selected: boolean;
  disabled: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onPick}
      className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm transition ${
        selected ? 'border-accent bg-accent/10' : 'bg-background hover:bg-muted'
      } ${disabled && !selected ? 'cursor-not-allowed opacity-50' : ''}`}
    >
      <span className={selected ? 'text-accent' : 'text-muted-foreground'}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium leading-snug">{title}</span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
      {amount > 0 && <span className="font-semibold tabular">-{formatVnd(amount)}</span>}
    </button>
  );
}

/** 1 dòng món ĐÃ LƯU trong đơn (có thể bớt ly / bỏ món khi khách đổi ý). */
function SavedLine({
  line,
  editable,
  onVoid,
}: {
  line: OrderLine;
  editable: boolean;
  onVoid: (quantity?: number) => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (q?: number) => {
    setBusy(true);
    await onVoid(q);
    setBusy(false);
    setAsking(false);
  };
  return (
    <div>
      <div className="flex gap-3">
        <div className="min-w-0 flex-1">
          <div className="font-medium">
            {line.quantity} × {line.name}
          </div>
          {line.toppings.map((t) => (
            <div key={t.id} className="text-xs text-muted-foreground">
              + {t.name}
            </div>
          ))}
          {line.note && <div className="text-xs italic text-muted-foreground">{line.note}</div>}
          {!line.sent && <div className="text-xs font-medium text-accent">Chưa gửi pha chế</div>}
        </div>
        <span className="text-sm font-semibold tabular">{formatVnd(line.lineTotal)}</span>
        {editable && (
          <button
            type="button"
            aria-label={`Bỏ ${line.name}`}
            aria-expanded={asking}
            onClick={() => setAsking(!asking)}
            className="-my-1 h-9 w-9 shrink-0 rounded-lg p-2 text-muted-foreground hover:bg-muted"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
      {asking && editable && (
        <div className="mt-1.5 flex flex-wrap gap-2">
          {line.quantity > 1 && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => run(1)}>
              Bỏ 1 ly
            </Button>
          )}
          <Button size="sm" variant="outline" className="text-destructive" disabled={busy} onClick={() => run()}>
            {line.quantity > 1 ? `Bỏ cả ${line.quantity} ly` : 'Bỏ món này'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
            Giữ lại
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * Khung đơn bên phải. `session` = null: đơn mới (món còn nằm trên máy này);
 * có `session`: đơn đang mở trên máy chủ, `cart` là phần khách gọi thêm.
 * PosApp đặt `key` theo đơn nên mỗi lần đổi đơn khung này khởi tạo lại.
 */
export function OrderPanel({
  cart,
  session,
  openOrders,
  initialPhone,
  onPhone,
  onSetQty,
  onClear,
  onSaved,
  onSession,
  onNew,
  onClosed,
  onSplit,
  onNotice,
}: {
  cart: CartItem[];
  session: OrderSession | null;
  openOrders: OpenOrder[];
  initialPhone: string;
  onPhone: (phone: string) => void;
  onSetQty: (key: string, qty: number) => void;
  onClear: () => void;
  /** Các món này đã lưu lên máy chủ -> bỏ khỏi giỏ. */
  onSaved: (items: CartItem[]) => void;
  /** Máy chủ trả trạng thái mới của đơn (kể cả đơn vừa được tạo). */
  onSession: (s: OrderSession) => void;
  /** Cất đơn này, sang đơn mới. */
  onNew: () => void;
  /** Đơn đã đóng (trả tiền xong / huỷ). */
  onClosed: (s: OrderSession) => void;
  onSplit: (r: { source: OrderSession; target: OrderSession }) => void;
  onNotice: (message: string) => void;
}) {
  const savedLines = session?.lines ?? [];
  const savedSubtotal = session ? (session.subtotal ?? session.total) : 0;
  const subtotal = savedSubtotal + cartTotal(cart);
  const phase: Phase = session?.status === 'PENDING_CASH' ? 'confirming_cash' : 'entry';
  // --- Khách tích điểm (liên thông App) ---
  const [phone, setPhone] = useState(session?.loyalty?.customerPhone ?? initialPhone);
  const [member, setMember] = useState<LoyaltyLookup | null>(null);
  const [usePts, setUsePts] = useState(session?.loyalty?.pointsUsed ?? 0);
  const [lookingUp, setLookingUp] = useState(false);
  // Khuyến mại (Mua 1 tặng 1 / Cốc thứ 2 9K): chỉ khách là thành viên App.
  const [promo, setPromo] = useState<{ label: string; discount: number; cups: number } | null>(null);
  // Voucher trong ví App. Mỗi đơn 1 ưu đãi: KM hoặc 1 voucher.
  // Mặc định là KM; voucher của khách chỉ dùng khi thu ngân bấm chọn (id voucher).
  const [vouchers, setVouchers] = useState<PosVoucher[]>([]);
  const [extraCode, setExtraCode] = useState(''); // mã khách đọc (đã tra)
  const [codeInput, setCodeInput] = useState('');
  const [codeBusy, setCodeBusy] = useState(false);
  const [pick, setPick] = useState<string | null>(session?.loyalty?.voucherId ?? null);
  const [promoHint, setPromoHint] = useState<string | null>(null);
  const qtyList = itemQty(cart, savedLines);
  const cartSig = qtyList.map((c) => `${c.productId}x${c.quantity}`).join(',');
  useEffect(() => {
    if (!member?.registered || !qtyList.length) {
      setPromo(null);
      setPromoHint(null);
      setVouchers([]);
      return;
    }
    let alive = true;
    const t = setTimeout(() => {
      const items = qtyList;
      api
        .promoPreview(items, subtotal)
        .then((r) => {
          if (!alive) return;
          setPromo(r.promo);
          setPromoHint(r.hint ?? null);
        })
        .catch(() => alive && (setPromo(null), setPromoHint(null)));
      api
        .voucherOptions(member.phone, items, subtotal, extraCode || undefined)
        .then((r) => alive && setVouchers(mergeVouchers(r)))
        .catch(() => alive && setVouchers([]));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member?.registered, member?.phone, cartSig, subtotal, extraCode]);
  const usable = vouchers.filter((v) => !v.reason);
  const best = usable.reduce<PosVoucher | null>(
    (a, b) => (!a || b.discount > a.discount ? b : a),
    null,
  );
  const voucher = usable.find((v) => v.id === pick) ?? null;
  const promoDiscount = voucher ? voucher.discount : (promo?.discount ?? 0);
  const afterPromo = Math.max(0, subtotal - promoDiscount);
  const maxUsable = member
    ? Math.min(
        member.balance,
        Math.floor((afterPromo * member.maxRedeemPercent) / member.pointValue),
      )
    : 0;
  const pts = Math.min(usePts, maxUsable);
  const discount = member ? pts * member.pointValue : 0;
  const total = Math.max(0, afterPromo - discount);
  const earnPreview = member ? Math.floor(total / member.pointsRate) : 0;
  const received = session?.received ?? 0;
  const due = Math.max(0, total - received);
  const [given, setGiven] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [qr, setQr] = useState<QrInfo | null>(null);
  const [holding, setHolding] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const resetVoucher = useCallback(() => {
    setVouchers([]);
    setExtraCode('');
    setCodeInput('');
    setPick(null);
  }, []);

  const load = useCallback(
    async (raw: string, keepPicks: boolean) => {
      if (!raw.trim()) return;
      setLookingUp(true);
      setError(null);
      try {
        const m = await api.lookupLoyalty(raw, subtotal);
        setMember(m);
        onPhone(raw);
        if (!keepPicks) {
          setUsePts(0);
          resetVoucher();
        }
      } catch (e) {
        setMember(null);
        setError(errMsg(e));
      } finally {
        setLookingUp(false);
      }
    },
    [onPhone, resetVoucher, subtotal],
  );
  const lookup = () => load(phone, false);

  // Mở lại đơn đã gắn khách -> nạp lại điểm + ưu đãi đang chọn.
  useEffect(() => {
    if (phone.trim()) void load(phone, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clearMember = () => {
    setMember(null);
    setPhone('');
    onPhone('');
    setUsePts(0);
    resetVoucher();
  };

  // Khách đọc mã (vd mã công khai không nằm trong ví).
  const addCode = async () => {
    const code = codeInput.trim().toUpperCase();
    if (!code || !member) return;
    setCodeBusy(true);
    setError(null);
    try {
      const r = await api.voucherOptions(member.phone, qtyList, subtotal, code);
      setVouchers(mergeVouchers(r));
      setExtraCode(code);
      setCodeInput('');
      if (r.byCode && !r.byCode.reason) setPick(r.byCode.id);
      else if (r.byCode) setError(`${code}: ${r.byCode.reason}`);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setCodeBusy(false);
    }
  };

  // 1 lần bấm = 1 mã. Mạng chập chờn phải bấm lại thì vẫn dùng mã cũ, nên máy chủ
  // không tạo đơn / thêm món 2 lần. Giỏ đổi -> mã mới.
  const keyRef = useRef<{ sig: string; key: string } | null>(null);

  /** Lưu món mới vào đơn trên máy chủ + gắn khách tích điểm. Trả đơn mới nhất. */
  const save = async (opts: { sendKitchen: boolean; label?: string }): Promise<OrderSession> => {
    let s = session;
    if (cart.length) {
      const sig = `${session?.id ?? 'new'}|${cart.map((c) => `${c.key}x${c.quantity}`).join(';')}`;
      if (keyRef.current?.sig !== sig) keyRef.current = { sig, key: newKey() };
      const body = { items: toAddItems(cart), sendKitchen: opts.sendKitchen, clientKey: keyRef.current.key };
      s = session
        ? await api.addOpenItems(session.id, body)
        : await api.createOpenOrder({ ...body, label: opts.label || undefined });
      keyRef.current = null;
      onSaved(cart);
      onSession(s);
    }
    if (!s) throw new Error('Đơn chưa có món');
    // SĐT khách để tích/tiêu điểm (chỉ trừ điểm khi thanh toán xong).
    if (member || s.loyalty?.customerPhone) {
      s = await api.setSessionCustomer(s.id, member?.phone ?? null, member ? pts : 0, voucher?.id);
      onSession(s);
    }
    return s;
  };

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  // Gửi pha chế, khách trả tiền sau.
  const hold = (label: string) =>
    act(async () => {
      const s = await save({ sendKitchen: true, label });
      setHolding(false);
      onNotice(`Đã lưu ${orderName(s)} và gửi pha chế`);
      onNew();
    });

  const addMore = () =>
    act(async () => {
      const s = await save({ sendKitchen: true });
      onNotice(`Đã thêm món vào ${orderName(s)} và gửi pha chế`);
    });

  const sendKitchen = () =>
    act(async () => {
      if (session) onSession(await api.sendOpenKitchen(session.id));
    });

  const startCash = () =>
    act(async () => {
      const s = await save({ sendKitchen: false });
      onSession(await api.payCash(s.id)); // -> chờ thu tiền
    });

  const confirmCash = () =>
    act(async () => {
      if (session) onClosed(await api.confirmCash(session.id)); // -> PAID + in bill
    });

  const back = () =>
    act(async () => {
      if (session) onSession(await api.reopenOrder(session.id));
    });

  const startTransfer = () =>
    act(async () => {
      const s = await save({ sendKitchen: false });
      setQr(await api.createQr(s.id)); // chờ webhook -> PosApp đóng đơn
      onSession(await api.getSession(s.id));
    });

  const cancelOrder = () =>
    act(async () => {
      if (!session) return;
      await api.cancelOpenOrder(session.id);
      onNotice(`Đã huỷ ${orderName(session)}`);
      onClosed({ ...session, status: 'CANCELLED' });
    });

  const voidLine = (id: number) => (quantity?: number) =>
    act(async () => {
      const s = await api.voidOpenItem(id, quantity);
      if (s.lines.length || cart.length) onSession(s);
      else {
        // Bỏ hết món = huỷ đơn.
        await api.cancelOpenOrder(s.id);
        onClosed({ ...s, status: 'CANCELLED' });
      }
    });

  const givenNum = Number(given.replace(/\D/g, '')) || 0;
  const change = givenNum - due;
  // Vừa chọn thêm món -> cuộn tới món đó.
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (cart.length) listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [cart.length]);
  const empty = cart.length === 0 && savedLines.length === 0;
  const unsent = savedLines.some((l) => !l.sent);
  const savedCups = savedLines.reduce((n, l) => n + l.quantity, 0);
  const others = openOrders.filter((o) => o.id !== session?.id && o.status === 'UNPAID');
  const canSplit = !!session && phase === 'entry' && !cart.length && (savedCups > 1 || others.length > 0);

  return (
    <div className="flex min-h-0 flex-col border-l bg-card/40">
      <div className="flex min-h-[57px] items-center justify-between gap-2 border-b px-4 py-2">
        {session ? (
          <button
            type="button"
            onClick={() => setRenaming(true)}
            title="Đổi tên đơn"
            className="flex min-w-0 items-center gap-1.5 text-left"
          >
            <h2 className="truncate text-lg font-bold">{orderName(session)}</h2>
            <Pencil className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </button>
        ) : (
          <h2 className="text-lg font-bold">Đơn mới</h2>
        )}
        {session && phase === 'entry' ? (
          <div className="flex shrink-0 gap-1.5">
            <Button
              size="sm"
              variant="outline"
              disabled={!canSplit || busy}
              title={cart.length ? 'Hãy thêm món mới vào đơn trước khi tách' : undefined}
              onClick={() => setSplitting(true)}
            >
              <Split className="h-4 w-4" /> Tách đơn
            </Button>
            <Button size="sm" variant="ghost" aria-label="Huỷ đơn" title="Huỷ đơn" disabled={busy} onClick={() => setCancelling(true)}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          !session &&
          !empty && (
            <button
              type="button"
              onClick={onClear}
              className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              <Trash2 className="h-4 w-4" /> Xoá hết
            </button>
          )
        )}
      </div>

      {cancelling && session && (
        <div className="space-y-2 border-b bg-destructive/10 p-4 text-sm">
          <p className="font-medium">
            Huỷ {orderName(session)} ({formatVnd(session.total)})? Đơn sẽ không được tính vào doanh thu.
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setCancelling(false)}>
              Giữ lại
            </Button>
            <Button size="sm" className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={busy} onClick={cancelOrder}>
              Huỷ đơn
            </Button>
          </div>
        </div>
      )}

      {/* Danh sách món */}
      <div ref={listRef} className="min-h-[5.5rem] flex-1 space-y-3 overflow-y-auto p-4">
        {empty && (
          <p className="py-10 text-center text-muted-foreground">
            Chọn món từ menu bên trái.
          </p>
        )}
        {savedLines.map((l) => (
          <SavedLine key={l.id} line={l} editable={phase === 'entry' && !busy} onVoid={voidLine(l.id)} />
        ))}
        {session && cart.length > 0 && (
          <p className="border-t pt-3 text-sm font-semibold text-accent">Gọi thêm</p>
        )}
        {cart.map((c) => (
          <div key={c.key} className="flex gap-3">
            <div className="min-w-0 flex-1">
              <div className="font-medium">
                {c.product.name}
                {c.product.sizeLabel && (
                  <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                    {c.product.sizeLabel}
                  </span>
                )}
              </div>
              {c.options.map((o) => (
                <div key={o.id} className="text-xs text-muted-foreground">
                  + {o.name}
                </div>
              ))}
              {c.note && (
                <div className="text-xs italic text-muted-foreground">
                  {c.note}
                </div>
              )}
              <div className="mt-1 text-sm font-semibold tabular">
                {formatVnd(c.unitPrice * c.quantity)}
              </div>
            </div>
            {phase === 'entry' && (
              <QuantityStepper
                value={c.quantity}
                min={0}
                onChange={(q) => onSetQty(c.key, q)}
              />
            )}
          </div>
        ))}
      </div>

      {/* Tổng + tính tiền thối + hành động */}
      {/* Khách + ưu đãi: cuộn riêng để tổng tiền và nút thanh toán luôn nằm trên màn hình */}
      <div className={`max-h-[38%] min-h-[4.5rem] space-y-3 overflow-y-auto border-t px-4 pt-3 ${phase !== 'entry' && !member ? 'hidden' : ''}`}>
        {/* Khách tích điểm */}
        <div className="rounded-xl border bg-card p-3">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <Star className="h-4 w-4 text-accent" /> Khách tích điểm
          </div>
          {!member ? (
            <div className="flex gap-2">
              <input
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && lookup()}
                placeholder="SĐT khách (không bắt buộc)"
                disabled={phase !== 'entry'}
                className="min-w-0 flex-1 rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:border-accent"
              />
              <Button
                size="sm"
                variant="outline"
                disabled={!phone.trim() || lookingUp || phase !== 'entry'}
                onClick={lookup}
              >
                <Search className="h-4 w-4" /> Tra
              </Button>
            </div>
          ) : (
            <div className="space-y-2 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold tabular">{member.phoneDisplay}</div>
                  <div className={member.registered ? 'text-success' : 'text-muted-foreground'}>
                    {member.registered
                      ? `Thành viên App${member.name ? ` · ${member.name}` : ''}`
                      : 'Chưa có App · điểm lưu tại quầy'}
                  </div>
                </div>
                {phase === 'entry' && (
                  <button
                    type="button"
                    onClick={clearMember}
                    aria-label="Bỏ khách"
                    className="rounded-md p-1 text-muted-foreground hover:bg-muted"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Điểm hiện có</span>
                <span className="font-bold tabular">
                  {formatNumber(member.balance)} điểm
                </span>
              </div>
              {maxUsable > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Dùng điểm</span>
                  <div className="flex items-center gap-2">
                    <input
                      inputMode="numeric"
                      value={pts ? String(pts) : ''}
                      onChange={(e) =>
                        setUsePts(Number(e.target.value.replace(/\D/g, '')) || 0)
                      }
                      placeholder="0"
                      disabled={phase !== 'entry'}
                      className="w-16 rounded-lg border bg-background px-2 py-1 text-right font-semibold tabular outline-none focus:border-accent"
                    />
                    <button
                      type="button"
                      disabled={phase !== 'entry'}
                      onClick={() => setUsePts(pts === maxUsable ? 0 : maxUsable)}
                      className="rounded-lg border px-2 py-1 text-xs font-medium hover:bg-muted"
                    >
                      {pts === maxUsable ? 'Bỏ' : `Tối đa ${maxUsable}`}
                    </button>
                  </div>
                </div>
              )}
              {member.registered && !empty && (
                <div className="space-y-1.5 border-t pt-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">Ưu đãi (chọn 1)</span>
                    {usable.length > 0 && (
                      <span className="text-xs text-muted-foreground">
                        {usable.length} voucher dùng được
                      </span>
                    )}
                  </div>
                  {promoHint && (
                    <p className="text-xs text-accent">{promoHint}</p>
                  )}
                  <div role="radiogroup" className="max-h-44 space-y-1.5 overflow-y-auto">
                    {promo && (
                      <DealRow
                        icon={<Gift className="h-4 w-4" />}
                        title={promo.label}
                        hint={`${promo.cups} ly được giảm`}
                        amount={promo.discount}
                        selected={!voucher}
                        disabled={phase !== 'entry'}
                        onPick={() => setPick(null)}
                      />
                    )}
                    {vouchers.map((v) => (
                      <DealRow
                        key={v.id}
                        icon={<Ticket className="h-4 w-4" />}
                        title={v.name}
                        hint={
                          v.reason ??
                          `${v.code} · ${v.label}${v.id === best?.id && v.discount > (promo?.discount ?? 0) ? ' · Lợi nhất' : ''}`
                        }
                        amount={v.discount}
                        selected={voucher?.id === v.id}
                        disabled={!!v.reason || phase !== 'entry'}
                        onPick={() => setPick(voucher?.id === v.id ? null : v.id)}
                      />
                    ))}
                    {!promo && !vouchers.length && (
                      <p className="text-xs text-muted-foreground">
                        Khách chưa có voucher dùng tại quầy.
                      </p>
                    )}
                  </div>
                  {phase === 'entry' && (
                    <div className="flex gap-2">
                      <input
                        value={codeInput}
                        onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                        onKeyDown={(e) => e.key === 'Enter' && addCode()}
                        placeholder="Nhập mã khách đọc"
                        aria-label="Mã voucher khách đọc"
                        className="min-w-0 flex-1 rounded-lg border bg-background px-2.5 py-1.5 text-sm outline-none focus:border-accent"
                      />
                      <button
                        type="button"
                        disabled={!codeInput.trim() || codeBusy}
                        onClick={addCode}
                        className="rounded-lg border px-3 text-xs font-medium hover:bg-muted disabled:opacity-50"
                      >
                        Áp mã
                      </button>
                    </div>
                  )}
                </div>
              )}
              <div className="text-xs text-muted-foreground">
                Đơn này được cộng +{earnPreview} điểm · 1 điểm = {formatVnd(member.pointValue)}
              </div>
            </div>
          )}
        </div>

        {(discount > 0 || promoDiscount > 0) && (
          <div className="space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Tiền hàng</span>
              <span className="tabular">{formatVnd(subtotal)}</span>
            </div>
            {promoDiscount > 0 && (
              <div className="flex justify-between font-medium text-accent">
                <span className="flex items-center gap-1">
                  {voucher ? <Ticket className="h-4 w-4" /> : <Gift className="h-4 w-4" />}{' '}
                  {voucher ? `Voucher ${voucher.code}` : `${promo?.label} (${promo?.cups} ly)`}
                </span>
                <span className="tabular">-{formatVnd(promoDiscount)}</span>
              </div>
            )}
            {discount > 0 && (
              <div className="flex justify-between text-success">
                <span>Dùng {pts} điểm</span>
                <span className="tabular">-{formatVnd(discount)}</span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 space-y-2.5 px-4 py-3">
        <div className="flex items-center justify-between">
          <span className="text-base font-semibold">Tổng cộng</span>
          <span className="text-2xl font-extrabold tabular text-accent">
            {formatVnd(total)}
          </span>
        </div>

        {received > 0 && (
          <div className="space-y-1 rounded-xl bg-info/10 p-3 text-sm">
            <div className="flex justify-between">
              <span>Đã nhận chuyển khoản</span>
              <span className="font-semibold tabular">{formatVnd(received)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>Còn phải thu</span>
              <span className="tabular">{formatVnd(due)}</span>
            </div>
          </div>
        )}

        {/* Bộ tính tiền thối: hiện khi đang thu tiền mặt */}
        {phase === 'confirming_cash' && (
        <div className="rounded-xl bg-muted/60 p-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-muted-foreground">
              Khách đưa
            </span>
            <input
              inputMode="numeric"
              value={given ? formatNumber(givenNum) : ''}
              onChange={(e) => setGiven(e.target.value)}
              placeholder="0"
              className="w-32 rounded-lg border bg-card px-3 py-2 text-right text-lg font-semibold tabular outline-none focus:border-accent"
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {QUICK.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setGiven(String(v))}
                className="rounded-lg border bg-card px-3 py-1 text-sm font-medium tabular hover:bg-muted"
              >
                {formatNumber(v)}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setGiven(String(due))}
              className="rounded-lg border bg-card px-3 py-1 text-sm font-medium hover:bg-muted"
            >
              Đủ tiền
            </button>
          </div>
          {givenNum > 0 && (
            <div className="mt-2 flex items-center justify-between">
              <span className="text-sm font-medium text-muted-foreground">
                Thối lại
              </span>
              <span
                className={`text-lg font-bold tabular ${
                  change < 0 ? 'text-muted-foreground' : 'text-success'
                }`}
              >
                {change >= 0 ? formatVnd(change) : 'Chưa đủ'}
              </span>
            </div>
          )}
        </div>
        )}

        {error && (
          <p className="rounded-lg bg-warning/15 px-3 py-2 text-sm text-warning-foreground">
            {error}
          </p>
        )}

        {phase === 'entry' && !session && (
          <Button size="lg" variant="outline" className="h-12 w-full text-base" disabled={empty || busy} onClick={() => setHolding(true)}>
            <Clock className="h-5 w-5" /> Lưu đơn, khách trả sau
          </Button>
        )}
        {phase === 'entry' && session && (cart.length > 0 || unsent) && (
          <Button size="lg" variant="primary" className="h-12 w-full text-base" disabled={busy} onClick={cart.length ? addMore : sendKitchen}>
            <ChefHat className="h-5 w-5" /> {cart.length ? 'Thêm vào đơn, gửi pha chế' : 'Gửi pha chế, trả sau'}
          </Button>
        )}
        {phase === 'entry' ? (
          <div className="grid grid-cols-2 gap-3">
            <Button
              size="lg"
              className="whitespace-nowrap px-3 text-base" variant="outline"
              disabled={empty || busy}
              onClick={startCash}
            >
              <Banknote className="h-5 w-5" /> Tiền mặt
            </Button>
            <Button
              size="lg"
              className="whitespace-nowrap px-3 text-base" variant="accent"
              disabled={empty || busy}
              onClick={startTransfer}
            >
              <QrCode className="h-5 w-5" /> Chuyển khoản
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            <Button
              size="lg"
              variant="success"
              className="w-full"
              disabled={busy}
              onClick={confirmCash}
            >
              <CheckCircle2 className="h-5 w-5" /> Xác nhận đã nhận tiền
            </Button>
            <Button variant="ghost" className="w-full" disabled={busy} onClick={back}>
              <Undo2 className="h-4 w-4" /> Quay lại sửa đơn
            </Button>
          </div>
        )}
      </div>

      {qr && session && (
        <QrDialog
          qr={qr}
          onClose={() => setQr(null)}
          onNext={onNew}
          onConfirmPaid={async () => onClosed(await api.confirmOpenTransfer(session.id))}
        />
      )}
      {holding && (
        <HoldDialog
          title="Lưu đơn, khách trả sau"
          hint="Món được gửi pha chế ngay. Đặt tên để dễ tìm lại khi khách gọi thêm hoặc trả tiền."
          confirmText="Lưu và gửi pha chế"
          busy={busy}
          onClose={() => setHolding(false)}
          onConfirm={hold}
        />
      )}
      {renaming && session && (
        <HoldDialog
          title="Đổi tên đơn"
          hint="Tên này hiện trên thanh đơn đang mở và phiếu pha chế."
          initial={session.label ?? ''}
          confirmText="Lưu tên"
          busy={busy}
          onClose={() => setRenaming(false)}
          onConfirm={(label) =>
            act(async () => {
              onSession(await api.setOpenLabel(session.id, label));
              setRenaming(false);
            })
          }
        />
      )}
      {splitting && session && (
        <SplitDialog
          session={session}
          others={others}
          onClose={() => setSplitting(false)}
          onDone={(r) => {
            setSplitting(false);
            onSplit(r);
          }}
        />
      )}
    </div>
  );
}