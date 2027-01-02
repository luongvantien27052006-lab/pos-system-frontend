// ============================================================
//  POS FRONTEND  src/components/pos/printer-alert.tsx
//  Cảnh báo lệnh in bị kẹt + nút "In lại" / "Bỏ qua".
// ============================================================

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, RotateCcw, TriangleAlert } from 'lucide-react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';

type Health = Awaited<ReturnType<typeof api.printHealth>>;
/** Kết quả sau khi bấm In lại mà vẫn chưa in được. */
type Problem = 'agent_off' | 'wrong_key' | 'printer' | 'network';

const WAIT_MS = 24_000; // chờ chương trình in lấy lệnh + in xong
const STEP_MS = 2_000;

/** "21:40", kèm ngày nếu không phải hôm nay. */
function timeLabel(iso?: string | null): string {
  if (!iso) return 'chưa có';
  const d = new Date(iso);
  const hm = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString()
    ? hm
    : `${hm} ngày ${d.getDate()}/${d.getMonth() + 1}`;
}

function countLabel(h: Health): string {
  const stamps = h.stuckStamps ?? 0;
  const bills = h.stuckCount - stamps;
  return [bills > 0 && `${bills} bill`, stamps > 0 && `${stamps} tem`].filter(Boolean).join(', ');
}

export function PrinterAlert() {
  const [health, setHealth] = useState<Health | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const alive = useRef(true);

  const check = useCallback(async () => {
    try {
      const h = await api.printHealth();
      if (alive.current) setHealth(h);
      return h;
    } catch {
      return null; // mất kết nối máy chủ: vòng sau thử lại
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void check();
    const t = setInterval(check, 30_000);
    return () => {
      alive.current = false;
      clearInterval(t);
    };
  }, [check]);

  // Hết kẹt -> lần kẹt sau bắt đầu lại từ đầu.
  const stuck = health?.stuckCount ?? 0;
  useEffect(() => {
    if (stuck === 0) {
      setProblem(null);
      setAsking(false);
    }
  }, [stuck]);

  const finish = useCallback((message: string) => {
    setDone(message);
    setTimeout(() => alive.current && setDone(null), 5_000);
  }, []);

  const retry = async () => {
    setRetrying(true);
    setProblem(null);
    setAsking(false);
    try {
      const { at } = await api.retryPrint();
      const since = new Date(at).getTime();
      const after = (iso?: string | null) => !!iso && new Date(iso).getTime() >= since;
      let last: Health | null = null;
      for (let waited = 0; waited < WAIT_MS && alive.current; waited += STEP_MS) {
        await new Promise((r) => setTimeout(r, STEP_MS));
        last = (await check()) ?? last;
        if (last && last.stuckCount === 0) {
          finish('Đã in xong');
          return;
        }
      }
      if (!alive.current) return;
      setProblem(
        !last
          ? 'network'
          : after(last.agentSeenAt)
            ? 'printer'
            : after(last.agentRejectedAt)
              ? 'wrong_key'
              : 'agent_off',
      );
    } catch {
      setProblem('network');
    } finally {
      if (alive.current) setRetrying(false);
    }
  };

  const skip = async () => {
    try {
      await api.skipPrint();
      setAsking(false);
      await check();
      finish('Đã bỏ các lệnh in cũ');
    } catch {
      setProblem('network');
    }
  };

  if (stuck === 0 || !health) {
    return done ? (
      <p role="status" className="flex items-center gap-2 border-b bg-success/10 px-4 py-2.5 text-sm font-semibold">
        <CheckCircle2 className="h-5 w-5 text-success" /> {done}
      </p>
    ) : null;
  }

  return (
    <div role="alert" className="border-b-2 border-warning bg-warning/15 px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-warning text-warning-foreground">
          <TriangleAlert className="h-5 w-5" />
        </span>
        <div className="min-w-[14rem] flex-1">
          <p className="font-bold">Chưa in được {countLabel(health)}</p>
          <p className="text-sm text-muted-foreground">
            Chờ in từ {timeLabel(health.oldestAt)}. Lần in cuối: {timeLabel(health.lastPrintedAt)}.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" disabled={retrying} onClick={() => setAsking(true)}>
            Bỏ qua
          </Button>
          <Button variant="accent" disabled={retrying} onClick={retry}>
            {retrying ? <Loader2 className="h-5 w-5 animate-spin" /> : <RotateCcw className="h-5 w-5" />}
            {retrying ? 'Đang in lại…' : 'In lại'}
          </Button>
        </div>
      </div>

      {asking && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-card p-3 text-sm">
          <p className="min-w-[14rem] flex-1">
            Không in {countLabel(health)} này nữa? Đơn hàng và doanh thu vẫn giữ nguyên.
          </p>
          <Button size="sm" variant="outline" onClick={() => setAsking(false)}>
            Giữ lại
          </Button>
          <Button size="sm" onClick={skip}>
            Không in nữa
          </Button>
        </div>
      )}

      {problem && !retrying && (
        <div className="mt-3 rounded-lg bg-card p-3 text-sm">
          {problem === 'agent_off' && (
            <>
              <p className="font-semibold">Chương trình in trên máy POS đang tắt.</p>
              <p className="mt-1">
                Mở ứng dụng Termux, gõ{' '}
                <code className="rounded bg-muted px-1.5 py-0.5 font-semibold">cd ~/print-agent</code> rồi Enter, gõ tiếp{' '}
                <code className="rounded bg-muted px-1.5 py-0.5 font-semibold">node agent.js</code> rồi Enter. Hoặc khởi
                động lại máy POS. Bill sẽ tự in ra.
              </p>
            </>
          )}
          {problem === 'printer' && (
            <>
              <p className="font-semibold">Chương trình in đang chạy nhưng máy in không nhận.</p>
              <p className="mt-1">
                Kiểm tra máy in đã bật, còn giấy, nắp đóng kín và cùng mạng WiFi với máy POS, rồi bấm In lại.
              </p>
            </>
          )}
          {problem === 'wrong_key' && (
            <>
              <p className="font-semibold">Chương trình in đang dùng sai khoá.</p>
              <p className="mt-1">
                Sửa dòng PRINT_AGENT_SECRET trong Termux cho khớp với khoá trong file THONG-TIN-VPS.txt, rồi chạy lại.
              </p>
            </>
          )}
          {problem === 'network' && (
            <p className="font-semibold">Máy POS đang mất kết nối mạng. Kiểm tra WiFi rồi bấm In lại.</p>
          )}
        </div>
      )}
    </div>
  );
}
