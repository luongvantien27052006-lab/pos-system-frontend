'use client';

import { useCallback, useEffect, useState } from 'react';
import { Banknote, CheckCircle2, Gift, QrCode, Search, Star, Ticket, Trash2, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useSocketEvent } from '@/lib/socket';
import { type CartItem, cartTotal, toAddItems } from '@/lib/cart';
import {
  type LoyaltyLookup,
  type OrderPaidEvent,
  type PosVoucher,
  type QrInfo,
  SOCKET_EVENTS,
} from '@/types';
import { formatNumber, formatVnd } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { QrDialog } from './qr-dialog';

type Phase = 'entry' | 'confirming_cash';

const QUICK = [50000, 100000, 200000, 500000];

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : 'Có lỗi xảy ra, thử lại';
}

/** Gộp số lượng theo món để gửi server tính khuyến mại / voucher. */
function cartQty(cart: CartItem[]) {
  const qty = new Map<number, number>();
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

export function OrderPanel({
  cart,
  onSetQty,
  onClear,
}: {
  cart: CartItem[];
  onSetQty: (key: string, qty: number) => void;
  onClear: () => void;
}) {
  const subtotal = cartTotal(cart);
  const [phase, setPhase] = useState<Phase>('entry');
  // --- Khách tích điểm (liên thông App) ---
  const [phone, setPhone] = useState('');
  const [member, setMember] = useState<LoyaltyLookup | null>(null);
  const [usePts, setUsePts] = useState(0);
  const [lookingUp, setLookingUp] = useState(false);
  // Khuyến mại (Mua 1 tặng 1 / Cốc thứ 2 9K): chỉ khách là thành viên App.
  const [promo, setPromo] = useState<{ label: string; discount: number; cups: number } | null>(null);
  // Voucher trong ví App. Mỗi đơn 1 ưu đãi: KM hoặc 1 voucher.
  // Mặc định là KM; voucher của khách chỉ dùng khi thu ngân bấm chọn (id voucher).
  const [vouchers, setVouchers] = useState<PosVoucher[]>([]);
  const [extraCode, setExtraCode] = useState(''); // mã khách đọc (đã tra)
  const [codeInput, setCodeInput] = useState('');
  const [codeBusy, setCodeBusy] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [promoHint, setPromoHint] = useState<string | null>(null);
  const cartSig = cart.map((c) => `${c.product.id}x${c.quantity}`).join(',');
  useEffect(() => {
    if (!member?.registered || !cart.length) {
      setPromo(null);
      setPromoHint(null);
      setVouchers([]);
      return;
    }
    let alive = true;
    const t = setTimeout(() => {
      const items = cartQty(cart);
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
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [given, setGiven] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [qr, setQr] = useState<QrInfo | null>(null);

  const resetVoucher = useCallback(() => {
    setVouchers([]);
    setExtraCode('');
    setCodeInput('');
    setPick(null);
  }, []);

  const reset = useCallback(() => {
    setPhase('entry');
    setSessionId(null);
    setGiven('');
    setQr(null);
    setError(null);
    setPhone('');
    setMember(null);
    setUsePts(0);
    resetVoucher();
    onClear();
  }, [onClear, resetVoucher]);

  const lookup = async () => {
    if (!phone.trim()) return;
    setLookingUp(true);
    setError(null);
    try {
      const m = await api.lookupLoyalty(phone, subtotal);
      setMember(m);
      setUsePts(0);
      resetVoucher();
    } catch (e) {
      setMember(null);
      setError(errMsg(e));
    } finally {
      setLookingUp(false);
    }
  };

  const clearMember = () => {
    setMember(null);
    setPhone('');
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
      const r = await api.voucherOptions(member.phone, cartQty(cart), subtotal, code);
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

  // Tiền về (xác nhận tiền mặt hoặc webhook CK) cho đơn này -> reset panel
  const onPaid = useCallback(
    (e: OrderPaidEvent) => {
      if (sessionId && e.sessionId === sessionId) reset();
    },
    [sessionId, reset],
  );
  useSocketEvent<OrderPaidEvent>(SOCKET_EVENTS.ORDER_PAID, onPaid);

  const createAndAddItems = async (): Promise<number> => {
    const s = await api.createCounterSession();
    await api.addItems(s.id, toAddItems(cart));
    // Gắn SĐT khách để tích/tiêu điểm (trừ điểm khi thanh toán xong).
    if (member) {
      await api.setSessionCustomer(s.id, member.phone, pts, voucher?.id);
    }
    setSessionId(s.id);
    return s.id;
  };

  const startCash = async () => {
    setBusy(true);
    setError(null);
    try {
      const id = await createAndAddItems();
      await api.payCash(id); // -> PENDING_CASH (chưa in)
      setPhase('confirming_cash');
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const confirmCash = async () => {
    if (!sessionId) return;
    setBusy(true);
    setError(null);
    try {
      await api.confirmCash(sessionId); // -> PAID + in 2 liên
      reset();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const startTransfer = async () => {
    setBusy(true);
    setError(null);
    try {
      const id = await createAndAddItems();
      const info = await api.createQr(id);
      setQr(info); // chờ webhook -> onPaid -> reset
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const givenNum = Number(given.replace(/\D/g, '')) || 0;
  const change = givenNum - total;
  const empty = cart.length === 0;

  return (
    <div className="flex min-h-0 flex-col border-l bg-card/40">
      <div className="flex items-center justify-between border-b p-4">
        <h2 className="text-lg font-bold">Đơn hiện tại</h2>
        {!empty && phase === 'entry' && (
          <button
            type="button"
            onClick={onClear}
            className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <Trash2 className="h-4 w-4" /> Xoá hết
          </button>
        )}
      </div>

      {/* Danh sách món */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {empty && (
          <p className="py-10 text-center text-muted-foreground">
            Chọn món từ menu bên trái.
          </p>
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
      <div className="space-y-3 border-t p-4">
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
        <div className="flex items-center justify-between">
          <span className="text-base font-semibold">Tổng cộng</span>
          <span className="text-2xl font-extrabold tabular text-accent">
            {formatVnd(total)}
          </span>
        </div>

        {/* Bộ tính tiền thối */}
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
              onClick={() => setGiven(String(total))}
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

        {error && (
          <p className="rounded-lg bg-warning/15 px-3 py-2 text-sm text-warning-foreground">
            {error}
          </p>
        )}

        {phase === 'entry' ? (
          <div className="grid grid-cols-2 gap-3">
            <Button
              size="lg"
              variant="outline"
              disabled={empty || busy}
              onClick={startCash}
            >
              <Banknote className="h-5 w-5" /> Tiền mặt
            </Button>
            <Button
              size="lg"
              variant="accent"
              disabled={empty || busy}
              onClick={startTransfer}
            >
              <QrCode className="h-5 w-5" /> Chuyển khoản
            </Button>
          </div>
        ) : (
          <Button
            size="lg"
            variant="success"
            className="w-full"
            disabled={busy}
            onClick={confirmCash}
          >
            <CheckCircle2 className="h-5 w-5" /> Xác nhận đã nhận tiền
          </Button>
        )}
      </div>

      {qr && <QrDialog qr={qr} onClose={reset} />}
    </div>
  );
}