// ============================================================
//  POS FRONTEND  src/app/pos/pos-app.tsx
//  >> CHEP DE (gan PrinterAlert)
// ============================================================

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '@/lib/api';
import { socketRooms, useSocketEvent } from '@/lib/socket';
import { type CartItem, cartCount, makeCartItem } from '@/lib/cart';
import { orderName } from '@/lib/open-orders';
import { formatVnd } from '@/lib/format';
import {
  type Menu,
  type MenuProduct,
  type OpenOrder,
  type OrderPaidEvent,
  type OrderSession,
  type PendingCashAlert,
  SOCKET_EVENTS,
} from '@/types';
import { CashAlerts } from '@/components/pos/cash-alerts';
import { PrinterAlert } from '@/components/pos/printer-alert';
import { MenuPanel } from '@/components/pos/menu-panel';
import { OnlineOrders } from '@/components/pos/online-orders';
import { OpenOrdersBar } from '@/components/pos/open-orders-bar';
import { OrderPanel } from '@/components/pos/order-panel';
import { Toast, type ToastState } from '@/components/ui/toast';
import { ToppingSheet } from '@/components/customer/topping-sheet';
import { BackButton } from '@/components/ui/back-button';
import { RefundAlert } from '@/components/pos/refund-alert';
import { ReviewAlert } from '@/components/pos/review-alert';
import { ScheduledOrders } from '@/components/pos/scheduled-orders';

const noop = () => undefined;

export function PosApp() {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [alerts, setAlerts] = useState<PendingCashAlert[]>([]);
  // --- Nhiều đơn cùng lúc: mỗi đơn có giỏ "gọi thêm" riêng, đổi qua lại không lẫn món ---
  const [openOrders, setOpenOrders] = useState<OpenOrder[]>([]);
  const [session, setSession] = useState<OrderSession | null>(null); // null = đơn mới
  const [carts, setCarts] = useState<Record<string, CartItem[]>>({});
  const [draftPhone, setDraftPhone] = useState('');
  const [round, setRound] = useState(0); // đổi -> khung đơn mới khởi tạo lại sạch
  const [toast, setToast] = useState<ToastState>(null);
  const closeToast = useCallback(() => setToast(null), []);
  const notice = useCallback((message: string) => setToast({ type: 'success', message }), []);
  const cartId = session ? String(session.id) : 'new';
  const cart = carts[cartId] ?? [];
  const sessionRef = useRef<OrderSession | null>(null);
  sessionRef.current = session;
  const roundRef = useRef(round);
  roundRef.current = round;
  const switchPanel = useCallback(() => setRound((n) => n + 1), []);
  // Đơn gốc vừa tách: thu xong phần tách thì tự quay về đơn gốc.
  const returnTo = useRef<number | null>(null);
  const [configuring, setConfiguring] = useState<MenuProduct | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    socketRooms.joinPos();
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [m, a] = await Promise.all([
          api.getMenu(),
          api.getPendingCash(),
        ]);
        if (!active) return;
        setMenu(m);
        setAlerts(a);
      } catch (e) {
        if (active) {
          setError(e instanceof Error ? e.message : 'Không tải được dữ liệu');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Món vừa ẩn/hiện ở trang quản lý -> menu quầy tự cập nhật, không cần tải lại trang.
  useEffect(() => {
    const t = setInterval(() => {
      api.getMenu().then(setMenu).catch(() => undefined);
    }, 60_000);
    return () => clearInterval(t);
  }, []);

  const setCart = useCallback(
    (fn: (prev: CartItem[]) => CartItem[]) =>
      setCarts((all) => ({ ...all, [cartId]: fn(all[cartId] ?? []) })),
    [cartId],
  );

  const addToCart = useCallback(
    (item: CartItem) => {
      if (sessionRef.current?.status === 'PENDING_CASH') {
        setToast({ type: 'error', message: 'Đơn đang chờ thu tiền. Bấm "Quay lại sửa đơn" để gọi thêm món.' });
        return;
      }
      setCart((prev) => {
        const idx = prev.findIndex((c) => c.key === item.key);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = {
            ...copy[idx],
            quantity: copy[idx].quantity + item.quantity,
          };
          return copy;
        }
        return [...prev, item];
      });
    },
    [setCart],
  );

  const setQty = useCallback(
    (key: string, qty: number) => {
      setCart((prev) =>
        qty <= 0
          ? prev.filter((c) => c.key !== key)
          : prev.map((c) => (c.key === key ? { ...c, quantity: qty } : c)),
      );
    },
    [setCart],
  );

  const clearCart = useCallback(() => setCart(() => []), [setCart]);

  /** Trừ đúng các món đã lưu lên máy chủ (món bấm thêm trong lúc chờ vẫn còn). */
  const onSaved = useCallback(
    (items: CartItem[]) => {
      const done = new Map(items.map((c) => [c.key, c.quantity]));
      setCart((prev) =>
        prev
          .map((c) => ({ ...c, quantity: c.quantity - (done.get(c.key) ?? 0) }))
          .filter((c) => c.quantity > 0),
      );
    },
    [setCart],
  );

  // ---------------- Danh sách đơn đang mở ----------------
  const refreshList = useCallback(async () => {
    try {
      setOpenOrders(await api.listOpenOrders());
    } catch {
      /* mất mạng thoáng qua: lần sau lấy lại */
    }
  }, []);

  const openSession = useCallback(
    async (id: number) => {
      try {
        const s = await api.getSession(id);
        if (s.status === 'PAID' || s.status === 'CANCELLED') {
          notice(`${orderName(s)} đã đóng`);
          void refreshList();
          return;
        }
        setSession(s);
        switchPanel();
      } catch (e) {
        setToast({ type: 'error', message: e instanceof Error ? e.message : 'Không mở được đơn' });
      }
    },
    [notice, refreshList, switchPanel],
  );

  const goNew = useCallback(() => {
    returnTo.current = null;
    setSession(null);
    switchPanel();
    void refreshList();
  }, [refreshList, switchPanel]);

  /** Đơn đã trả xong / huỷ: dọn khung, quay về đơn gốc nếu vừa tách. */
  const closeOrder = useCallback(
    (s: Pick<OrderSession, 'id'>) => {
      setOpenOrders((l) => l.filter((o) => o.id !== s.id));
      // Món gọi thêm chưa kịp lưu -> chuyển sang đơn mới, không mất.
      setCarts((all) => {
        const { [String(s.id)]: left, ...rest } = all;
        return left?.length ? { ...rest, new: [...(rest.new ?? []), ...left] } : rest;
      });
      if (sessionRef.current?.id === s.id) {
        const back = returnTo.current;
        returnTo.current = null;
        setSession(null);
        switchPanel();
        if (back && back !== s.id) void openSession(back);
      }
      void refreshList();
    },
    [openSession, refreshList, switchPanel],
  );

  /** Máy chủ trả trạng thái mới của đơn đang xem. */
  const onSession = useCallback(
    (s: OrderSession) => {
      // Thu ngân đã chuyển sang đơn khác trong lúc chờ -> không kéo màn hình về.
      if (roundRef.current !== round) {
        void refreshList();
        return;
      }
      if (s.status === 'PAID' || s.status === 'CANCELLED') {
        closeOrder(s);
        return;
      }
      if (!sessionRef.current) {
        // Đơn mới vừa được tạo trên máy chủ: món bấm thêm trong lúc chờ đi theo đơn.
        setCarts((all) => ({ ...all, new: [], [String(s.id)]: all.new ?? [] }));
        setDraftPhone('');
      }
      setSession(s);
      void refreshList();
    },
    [closeOrder, refreshList, round],
  );
  const onNew = useCallback(() => {
    if (roundRef.current === round) goNew();
  }, [goNew, round]);

  const onPaid = useCallback(
    (e: OrderPaidEvent) => {
      const name = orderName({ id: e.sessionId, label: e.label ?? null, tableNumber: e.tableNumber });
      if (e.overpaid) {
        setToast({
          type: 'error',
          message: `${name} đã trả, khách chuyển THỪA ${formatVnd(e.overpaid)}`,
          ms: 15_000,
        });
      } else {
        notice(
          `${name} đã trả${e.amount ? ` ${formatVnd(e.amount)}` : ''} ${
            e.paymentMethod === 'BANK_TRANSFER' ? 'chuyển khoản' : 'tiền mặt'
          }`,
        );
      }
      closeOrder({ id: e.sessionId });
    },
    [closeOrder, notice],
  );
  useSocketEvent<OrderPaidEvent>(SOCKET_EVENTS.ORDER_PAID, onPaid);

  const syncActive = useCallback(async () => {
    const cur = sessionRef.current;
    if (!cur) return;
    try {
      const s = await api.getSession(cur.id);
      if (sessionRef.current?.id === s.id) {
        if (s.status === 'PAID' || s.status === 'CANCELLED') {
          notice(`${orderName(s)} ${s.status === 'PAID' ? 'đã trả tiền' : 'đã đóng'}`);
          closeOrder(s);
        } else setSession(s);
      }
    } catch {
      /* thử lại ở lần sau */
    }
  }, [closeOrder, notice]);

  const onUpdated = useCallback(
    (e: { sessionId: number }) => {
      void refreshList();
      if (e.sessionId === sessionRef.current?.id) void syncActive();
    },
    [refreshList, syncActive],
  );
  useSocketEvent<{ sessionId: number }>(SOCKET_EVENTS.ORDER_UPDATED, onUpdated);

  // Dự phòng khi kết nối tức thời bị rớt: tự kiểm tra lại mỗi 12 giây.
  useEffect(() => {
    void refreshList();
    const t = setInterval(() => {
      void refreshList();
      void syncActive();
    }, 12_000);
    return () => clearInterval(t);
  }, [refreshList, syncActive]);

  const onSplit = useCallback(
    (r: { source: OrderSession; target: OrderSession }) => {
      const merged = r.source.status === 'CANCELLED' || r.source.lines.length === 0;
      returnTo.current = merged ? null : r.source.id;
      notice(
        merged
          ? `Đã gộp vào ${orderName(r.target)}`
          : `Đã tách ${formatVnd(r.target.total)} sang ${orderName(r.target)}`,
      );
      switchPanel();
      setSession(r.target); // mở luôn phần tách để tính tiền
      void refreshList();
    },
    [notice, refreshList, switchPanel],
  );

  const handleTap = (p: MenuProduct) => {
    if (p.options.length > 0) setConfiguring(p);
    else addToCart(makeCartItem(p, 1, []));
  };

  if (error) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-8 text-center text-muted-foreground">
        {error}
      </main>
    );
  }
  if (!menu) {
    return (
      <main className="flex min-h-dvh items-center justify-center gap-2 p-8 text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin" /> Đang tải…
      </main>
    );
  }

  return (
    <div className="flex h-dvh flex-col">
      <div className="flex items-center border-b bg-card px-3 py-1.5">
        <BackButton label="Trang chủ" href="/" />
      </div>
      <RefundAlert />
      <ReviewAlert />
      <ScheduledOrders />
      <PrinterAlert />
      <CashAlerts initial={alerts} />
      <OnlineOrders />
      <OpenOrdersBar
        orders={openOrders}
        activeId={session?.id ?? null}
        draftCount={cartCount(carts.new ?? [])}
        onSelect={(id) => {
          returnTo.current = null;
          void openSession(id);
        }}
        onNew={goNew}
      />
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[minmax(0,1fr)]">
        <MenuPanel menu={menu} onTap={handleTap} />
        <OrderPanel
          key={round}
          cart={cart}
          session={session}
          openOrders={openOrders}
          initialPhone={session ? '' : draftPhone}
          onPhone={session ? noop : setDraftPhone}
          onSetQty={setQty}
          onClear={clearCart}
          onSaved={onSaved}
          onSession={onSession}
          onNew={onNew}
          onClosed={closeOrder}
          onSplit={onSplit}
          onNotice={notice}
        />
      </div>

      {configuring && (
        <ToppingSheet
          product={configuring}
          onClose={() => setConfiguring(null)}
          onAdd={addToCart}
        />
      )}
      <Toast toast={toast} onClose={closeToast} />
    </div>
  );
}