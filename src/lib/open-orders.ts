import type { OpenOrder, OrderSession } from '@/types';

/** Tên ngắn để thu ngân nhận ra đơn: tên gợi nhớ > bàn > số đơn. */
export function orderName(o: Pick<OpenOrder | OrderSession, 'id' | 'label' | 'tableNumber'>): string {
  return o.label || (o.tableNumber ? `Bàn ${o.tableNumber}` : `Đơn #${o.id}`);
}

/** Mã ngẫu nhiên cho 1 lần bấm (gửi lại cùng mã thì máy chủ không làm lần 2). */
export function newKey(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

export function minutesSince(iso: string, now: number): string {
  const m = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  return m < 1 ? 'vừa xong' : m < 60 ? `${m} phút` : `${Math.floor(m / 60)}g${String(m % 60).padStart(2, '0')}`;
}
