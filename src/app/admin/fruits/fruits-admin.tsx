// ==================================================================
//  POS FRONTEND (Next.js)
//  src/app/admin/fruits/fruits-admin.tsx
//  Quan ly mon "Trái cây gọt sẵn" — THEM/SUA/XOA.
//  Goi qua backend POS (/api/fruits) -> backend POS proxy sang App
//  (x-internal-secret), GIONG HET news/voucher. Dung chung phien
//  dang nhap POS, KHONG can passcode rieng.
//  Moi mon co 3 size S(400g)/M(600g)/L(800g); gia size THAY gia.
//  Gia goc = gia size S.
// ==================================================================

'use client';

import { useEffect, useState, useCallback } from 'react';
import { Loader2, Plus, Pencil, Trash2, Save, X, RefreshCw } from 'lucide-react';
import { api, ApiError, type FruitProduct, type FruitOption } from '@/lib/api';
import type { AdminOption } from '@/types';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Toast, type ToastState } from '@/components/ui/toast';

const FRUIT_CATEGORY = 'Trái cây gọt sẵn';
const SIZE_GROUP = 'Kích cỡ';

const inputCls =
  'w-full rounded-xl border bg-background px-3 py-2 outline-none transition focus:border-accent';

function money(n: number) {
  return (n || 0).toLocaleString('vi-VN') + 'đ';
}

function sizePrice(p: FruitProduct, id: string): number {
  const o = (p.options ?? []).find((x) => x.id === id && x.groupName === SIZE_GROUP);
  return o ? o.price : 0;
}

function buildSizeOptions(s: number, m: number, l: number): FruitOption[] {
  return [
    { id: 'size_s', name: 'S · 400g', price: s, groupName: SIZE_GROUP },
    { id: 'size_m', name: 'M · 600g', price: m, groupName: SIZE_GROUP },
    { id: 'size_l', name: 'L · 800g', price: l, groupName: SIZE_GROUP },
  ];
}

export function FruitsAdmin() {
  const [products, setProducts] = useState<FruitProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [priceS, setPriceS] = useState('');
  const [priceM, setPriceM] = useState('');
  const [priceL, setPriceL] = useState('');
  const [calories, setCalories] = useState('');
  const [healthTags, setHealthTags] = useState('');
  const [isSeasonal, setIsSeasonal] = useState(false);
  const [saving, setSaving] = useState(false);

  // Topping cho món trái cây (đồng bộ lên app cùng options, KHÔNG đụng size).
  const [toppings, setToppings] = useState<AdminOption[]>([]);
  const [selTopping, setSelTopping] = useState<Set<number>>(new Set());

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      setProducts(await api.listFruits());
    } catch (e) {
      setToast({
        type: 'error',
        message: e instanceof ApiError ? e.message : 'Không tải được danh sách',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  // Tải danh sách topping POS đang hoạt động (để gán cho món trái cây).
  useEffect(() => {
    api
      .listOptions()
      .then((os) => setToppings(os.filter((o) => o.isActive)))
      .catch(() => undefined);
  }, []);

  const toggleTopping = (id: number) =>
    setSelTopping((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setPriceS('');
    setPriceM('');
    setPriceL('');
    setCalories('');
    setHealthTags('');
    setIsSeasonal(false);
    setSelTopping(new Set());
  };

  const startEdit = (p: FruitProduct) => {
    setEditingId(p.id);
    setName(p.name);
    setPriceS(String(sizePrice(p, 'size_s') || p.price || ''));
    setPriceM(String(sizePrice(p, 'size_m') || ''));
    setPriceL(String(sizePrice(p, 'size_l') || ''));
    setCalories(String((p as { calories?: number }).calories ?? ''));
    const tags =
      (p as { health_tags?: string[]; healthTags?: string[] }).health_tags ??
      (p as { healthTags?: string[] }).healthTags;
    setHealthTags(Array.isArray(tags) ? tags.join(', ') : '');
    setIsSeasonal(
      Boolean(
        (p as { is_seasonal?: boolean; isSeasonal?: boolean }).is_seasonal ??
          (p as { isSeasonal?: boolean }).isSeasonal,
      ),
    );
    // Chọn sẵn topping đã gắn cho món (option id dạng 'topping_<id>').
    const picked = (p.options ?? [])
      .filter((o) => o.groupName !== SIZE_GROUP)
      .map((o) => {
        const mt = /^topping_(\d+)$/.exec(String(o.id));
        return mt ? Number(mt[1]) : null;
      })
      .filter((x): x is number => x !== null);
    setSelTopping(new Set(picked));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submit = async () => {
    if (!name.trim()) {
      setToast({ type: 'error', message: 'Nhập tên món' });
      return;
    }
    const s = Number(priceS),
      m = Number(priceM),
      l = Number(priceL);
    if (![s, m, l].every((x) => Number.isFinite(x) && x >= 1000)) {
      setToast({
        type: 'error',
        message: 'Cả 3 giá S/M/L phải ≥ 1.000đ (nhập theo đồng, vd 180000)',
      });
      return;
    }
    setSaving(true);
    try {
      const toppingOptions: FruitOption[] = toppings
        .filter((t) => selTopping.has(t.id))
        .map((t) => ({
          id: `topping_${t.id}`,
          name: t.name,
          price: t.price,
          groupName: t.groupName || 'Topping',
        }));
      const options = [...buildSizeOptions(s, m, l), ...toppingOptions];
      if (editingId) {
        await api.updateFruit(editingId, {
          name: name.trim(),
          price: s,
          options,
          calories: Number(calories) || undefined,
          healthTags: healthTags.split(',').map((t) => t.trim()).filter(Boolean),
          isSeasonal,
        });
        setToast({ type: 'success', message: 'Đã cập nhật món' });
      } else {
        await api.createFruit({
          name: name.trim(),
          category: FRUIT_CATEGORY,
          price: s,
          displayOrder: 100,
          isAvailable: true,
          options,
          calories: Number(calories) || undefined,
          healthTags: healthTags.split(',').map((t) => t.trim()).filter(Boolean),
          isSeasonal,
        });
        setToast({ type: 'success', message: 'Đã thêm món' });
      }
      resetForm();
      await loadProducts();
    } catch (e) {
      setToast({
        type: 'error',
        message: e instanceof ApiError ? e.message : 'Lưu thất bại',
      });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (p: FruitProduct) => {
    if (!window.confirm(`Xoá món "${p.name}"? Thao tác này không hoàn tác.`)) return;
    try {
      await api.deleteFruit(p.id);
      setToast({ type: 'success', message: 'Đã xoá món' });
      if (editingId === p.id) resetForm();
      await loadProducts();
    } catch (e) {
      setToast({
        type: 'error',
        message: e instanceof ApiError ? e.message : 'Xoá thất bại',
      });
    }
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Danh mục “{FRUIT_CATEGORY}” · {products.length} món · đồng bộ trực tiếp với app
        </p>
        <Button size="sm" variant="secondary" onClick={loadProducts}>
          <RefreshCw className="h-4 w-4" /> Tải lại
        </Button>
      </div>

      <section className="mb-6 rounded-2xl border bg-card p-4">
        <h2 className="mb-3 font-bold">{editingId ? `Sửa: ${name}` : 'Thêm món mới'}</h2>
        <label className="block text-xs font-medium text-muted-foreground">
          Tên món
          <input
            className={`${inputCls} mt-1`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Măng cụt"
          />
        </label>
        <div className="mt-3 grid grid-cols-3 gap-3">
          {[
            ['S · 400g', priceS, setPriceS] as const,
            ['M · 600g', priceM, setPriceM] as const,
            ['L · 800g', priceL, setPriceL] as const,
          ].map(([label, val, setter]) => (
            <label key={label} className="block text-xs font-medium text-muted-foreground">
              Giá {label}
              <input
                className={`${inputCls} mt-1`}
                value={val}
                onChange={(e) => setter(e.target.value)}
                inputMode="numeric"
                placeholder="180000"
              />
              {val && Number(val) > 0 && (
                <span className="mt-1 block text-[11px] text-accent">{money(Number(val))}</span>
              )}
            </label>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Nhập giá theo <b>đồng</b> (ví dụ 180.000đ → gõ <b>180000</b>). Giá hiển thị mặc định trên app là giá size S.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="block text-xs font-medium text-muted-foreground">
            Calo (kcal)
            <input
              type="number"
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              value={calories}
              onChange={(e) => setCalories(e.target.value)}
              placeholder="VD 120"
            />
          </label>
          <label className="block text-xs font-medium text-muted-foreground">
            Nhãn sức khỏe (cách nhau dấu phẩy)
            <input
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              value={healthTags}
              onChange={(e) => setHealthTags(e.target.value)}
              placeholder="Detox, Ít đường"
            />
          </label>
        </div>
        <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={isSeasonal}
            onChange={(e) => setIsSeasonal(e.target.checked)}
          />
          <span>Trái cây theo mùa (hiện ở mục gợi ý trên app)</span>
        </label>

        {toppings.length > 0 && (
          <div className="mt-4">
            <p className="mb-1 text-xs font-medium text-muted-foreground">
              Topping cho món (tuỳ chọn) — cộng thêm giá, KHÔNG ảnh hưởng size
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {toppings.map((t) => {
                const on = selTopping.has(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleTopping(t.id)}
                    className={cn(
                      'rounded-xl border-2 px-3 py-2 text-left text-sm transition',
                      on
                        ? 'border-accent bg-accent/10'
                        : 'border-border text-muted-foreground',
                    )}
                  >
                    <span className="block font-medium text-foreground">
                      {t.name}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {money(t.price)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-3 flex items-center gap-2">
          <Button size="sm" variant="primary" disabled={saving} onClick={submit}>
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : editingId ? (
              <Save className="h-4 w-4" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            {editingId ? 'Lưu' : 'Thêm món'}
          </Button>
          {editingId && (
            <Button size="sm" variant="ghost" onClick={resetForm}>
              <X className="h-4 w-4" /> Huỷ
            </Button>
          )}
        </div>
      </section>

      <section className="rounded-2xl border bg-card p-4">
        <h2 className="mb-3 font-bold">Danh sách món ({products.length})</h2>
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Đang tải…
          </div>
        ) : products.length === 0 ? (
          <p className="text-sm text-muted-foreground">Chưa có món nào. Thêm ở trên.</p>
        ) : (
          <div className="divide-y divide-border">
            {products.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{p.name}</span>
                    {p.is_available === false && (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px]">đã ẩn</span>
                    )}
                    {(p.hide_app || p.hide_pos) && (
                      <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs">
                        {p.hide_app ? 'Chỉ bán tại quầy' : 'Chỉ bán trên App'}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    S {money(sizePrice(p, 'size_s'))} · M {money(sizePrice(p, 'size_m'))} · L{' '}
                    {money(sizePrice(p, 'size_l'))}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    onClick={() => startEdit(p)}
                    className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    title="Sửa"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => remove(p)}
                    className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-red-600"
                    title="Xoá"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}