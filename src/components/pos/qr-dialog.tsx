'use client';

import { useState } from 'react';
import Image from 'next/image';
import { Loader2, X } from 'lucide-react';
import type { QrInfo } from '@/types';
import { formatVnd } from '@/lib/format';
import { Button } from '@/components/ui/button';

export function QrDialog({
  qr,
  onClose,
  onNext,
  onConfirmPaid,
}: {
  qr: QrInfo;
  onClose: () => void;
  /** Để khách này tự quét, chuyển sang phục vụ khách tiếp theo. */
  onNext?: () => void;
  /** Thu ngân đã thấy tiền trên app ngân hàng nhưng POS chưa báo. */
  onConfirmPaid?: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quét mã chuyển khoản"
        className="max-h-[96dvh] w-full max-w-sm overflow-y-auto rounded-2xl bg-card p-6 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">Quét mã chuyển khoản</h2>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="rounded-full p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <Image
          src={qr.qrImageUrl}
          alt="Mã VietQR"
          width={280}
          height={280}
          unoptimized
          className="mx-auto rounded-xl border bg-white"
        />
        <p className="mt-3 text-3xl font-extrabold tabular text-accent">
          {formatVnd(qr.amount)}
        </p>
        <p className="text-sm text-muted-foreground">
          Nội dung: <span className="font-semibold">{qr.orderCode}</span>
        </p>
        <div className="mt-3 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Đang chờ tiền về…
        </div>
        {onNext && (
          <Button size="lg" variant="outline" className="mt-4 w-full text-base" onClick={onNext}>
            Phục vụ khách tiếp theo
          </Button>
        )}
        {onConfirmPaid &&
          (asking ? (
            <div className="mt-3 space-y-2 rounded-xl bg-muted/60 p-3 text-sm">
              <p>
                Bạn đã thấy <b>{formatVnd(qr.amount)}</b> trong app ngân hàng của quán chưa?
              </p>
              {error && <p role="alert" className="text-destructive">{error}</p>}
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="outline" onClick={() => setAsking(false)}>
                  Chưa thấy
                </Button>
                <Button
                  size="sm"
                  variant="success"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError(null);
                    try {
                      await onConfirmPaid();
                    } catch (e) {
                      setError(e instanceof Error ? e.message : 'Có lỗi xảy ra, thử lại');
                      setBusy(false);
                    }
                  }}
                >
                  Đã nhận đủ
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAsking(true)}
              className="mt-3 w-full py-2 text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
            >
              Tiền đã về mà POS chưa báo?
            </button>
          ))}
      </div>
    </div>
  );
}
