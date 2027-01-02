// ============================================================
//  POS FRONTEND  src/lib/api.ts
//  >> CHEP DE (createVoucher them maxDiscountAmount)
// ============================================================

// ==================================================================
//  POS FRONTEND  (Next.js)
//  Dat tai:  src/lib/api.ts
//  >> CHEP DE (thay file co san)
// ==================================================================

import type {
  AddItemInput,
  AdminOption,
  AdminProduct,
  AdminTable,
  AppOrder,
  Menu,
  OpenOrder,
  OrderSession,
  PendingCashAlert,
  PrepStatus,
  QrInfo,
  MonthlyRevenue,
  RevenueSummary,
  StoreHours,
  TableInfo,
  NewsItem,
  NewsKind,
  VoucherItem,
  PosVoucher,
  VoucherChannel,
  LoyaltyLookup,
} from '@/types';

// Mọi lời gọi đi qua proxy Next.js (/api/pos/...) — proxy tự thêm secret +
// kiểm cookie cho route admin. Backend không nhận gọi thẳng nữa (PosSecretGuard).
const BASE_URL = '/api/pos';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(
  path: string,
  init?: Omit<RequestInit, 'body'> & { body?: unknown },
): Promise<T> {
  const { body, headers, ...rest } = init ?? {};
  const res = await fetch(`${BASE_URL}${path}`, {
    ...rest,
    headers: { 'Content-Type': 'application/json', ...(headers ?? {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });

  if (!res.ok) {
    let message = `Lỗi ${res.status}`;
    try {
      const data = (await res.json()) as { message?: string | string[] };
      if (data?.message) {
        message = Array.isArray(data.message)
          ? data.message.join(', ')
          : data.message;
      }
    } catch {
      /* body không phải JSON -> giữ message mặc định */
    }
    throw new ApiError(res.status, message);
  }

  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** Đánh giá xấu từ App — kèm liên hệ khách để quán gọi lại. */
export type NegativeReview = {
  id: string;
  productId: string;
  productName: string | null;
  stars: number;
  comment: string | null;
  customerName: string | null;
  customerPhone: string | null;
  orderId: string | null;
  orderCode: string | null;
  createdAt: string;
  handledAt: string | null;
  handledBy: string | null;
  handledNote: string | null;
};

// Món trái cây (nằm ở App backend; id là UUID; kèm options size).
export type FruitOption = {
  id: string;
  name: string;
  price: number;
  groupName?: string;
};
export type FruitProduct = {
  id: string;
  name: string;
  price: number;
  category?: string;
  is_available?: boolean;
  hide_pos?: boolean;
  hide_app?: boolean;
  options?: FruitOption[];
};

// Bill lịch sử bán hàng (quầy + bàn + app).
export type CashReconcile = {
  id: number;
  date: string;
  expected: number;
  counted: number;
  difference: number;
  note: string | null;
  createdAt: string;
};
export type PendingRefund = {
  id: string;
  order_id: string;
  user_id: string;
  amount: number | string;
  requested_by: string | null;
  bank_account: string | null;
  bank_name: string | null;
  bank_code: string | null;
  account_holder: string | null;
  requested_at: string;
  order_created_at: string | null;
  customer_phone: string | null;
  customer_name: string | null;
};
export type CompletedRefund = {
  id: string;
  order_id: string;
  amount: number | string;
  status: string;
  note: string | null;
  requested_by: string | null;
  completed_by: string | null;
  bank_account: string | null;
  bank_name: string | null;
  account_holder: string | null;
  requested_at: string;
  completed_at: string;
  customer_phone: string | null;
  customer_name: string | null;
};
export type BillTopping = { name: string; unitPrice: number };
export type BillItem = {
  name: string;
  unitPrice: number;
  quantity: number;
  toppings: BillTopping[];
};
export type Bill = {
  source: 'COUNTER' | 'TABLE' | 'APP';
  code: string | null;
  sessionId?: number | null;
  appOrderId?: string | null;
  createdAt: string | null;
  paymentMethod: string | null;
  paymentStatus?: string | null;
  prepStatus?: string | null;
  fulfillment?: string | null;
  total: number;
  tableNumber?: string | null;
  customer?: { name: string | null; phone: string | null } | null;
  items: BillItem[];
};
export type AdminCategory = {
  id: number;
  name: string;
  displayOrder: number;
  isActive: boolean;
  productCount: number;
};
export type ScheduledOrder = {
  id: string;
  scheduled_for: string;
  created_at: string;
  final_amount: number | string;
  payment_method: string;
  payment_status: string;
  delivery_address: Record<string, unknown> | null;
  customer_name: string | null;
  customer_phone: string | null;
  items: {
    name: string | null;
    quantity: number;
    unit_price: number | string;
    options: { name: string; price: number; groupName?: string | null }[] | null;
  }[];
};

export const api = {
  // --- Menu & bàn ---
  getMenu: () => request<Menu>('/menu'),
  getTables: () => request<TableInfo[]>('/tables'),

  // --- Phiên đơn ---
  getTableSession: (tableNumber: string) =>
    request<OrderSession>(
      `/orders/table/${encodeURIComponent(tableNumber)}/session`,
      { method: 'POST' },
    ),
  createCounterSession: (tableNumber?: string) =>
    request<OrderSession>('/orders/counter/session', {
      method: 'POST',
      body: { tableNumber },
    }),
  getSession: (sessionId: number) =>
    request<OrderSession>(`/orders/${sessionId}`),
  addItems: (sessionId: number, items: AddItemInput[]) =>
    request<OrderSession>(`/orders/${sessionId}/items`, {
      method: 'POST',
      body: { items },
    }),
  voidItem: (itemId: number) =>
    request<OrderSession>(`/orders/items/${itemId}/void`, { method: 'POST' }),

  getPendingCash: () => request<PendingCashAlert[]>('/orders/pending-cash'),

  // --- Nhiều đơn mở tại quầy (chỉ nhân viên) ---
  listOpenOrders: () => request<OpenOrder[]>('/open-orders'),
  createOpenOrder: (body: {
    items: AddItemInput[];
    label?: string;
    sendKitchen?: boolean;
    clientKey: string;
  }) => request<OrderSession>('/open-orders', { method: 'POST', body }),
  addOpenItems: (
    id: number,
    body: { items: AddItemInput[]; sendKitchen?: boolean; clientKey: string },
  ) => request<OrderSession>(`/open-orders/${id}/items`, { method: 'POST', body }),
  setOpenLabel: (id: number, label: string) =>
    request<OrderSession>(`/open-orders/${id}/label`, { method: 'POST', body: { label } }),
  sendOpenKitchen: (id: number) =>
    request<OrderSession>(`/open-orders/${id}/kitchen`, { method: 'POST' }),
  voidOpenItem: (itemId: number, quantity?: number) =>
    request<OrderSession>(`/open-orders/items/${itemId}/void`, {
      method: 'POST',
      body: quantity ? { quantity } : {},
    }),
  splitOpenOrder: (
    id: number,
    body: {
      lines: { itemId: number; quantity: number }[];
      targetSessionId?: number;
      label?: string;
      clientKey: string;
    },
  ) =>
    request<{ source: OrderSession; target: OrderSession }>(`/open-orders/${id}/split`, {
      method: 'POST',
      body,
    }),
  reopenOrder: (id: number) =>
    request<OrderSession>(`/open-orders/${id}/reopen`, { method: 'POST' }),
  cancelOpenOrder: (id: number) =>
    request<{ ok: true }>(`/open-orders/${id}/cancel`, { method: 'POST' }),
  confirmOpenTransfer: (id: number) =>
    request<OrderSession>(`/open-orders/${id}/confirm-transfer`, { method: 'POST' }),

  // --- Đơn online từ App F&B ---
  getActiveAppOrders: () => request<AppOrder[]>('/app-orders/active'),
  updateAppOrderStatus: (appOrderId: string, status: PrepStatus) =>
    request<AppOrder>(
      `/app-orders/${encodeURIComponent(appOrderId)}/status`,
      { method: 'PATCH', body: { status } },
    ),
  confirmAppOrderPayment: (appOrderId: string) =>
    request<AppOrder>(
      `/app-orders/${encodeURIComponent(appOrderId)}/payment`,
      { method: 'PATCH' },
    ),
  /** Nhân viên báo khách không nhận / từ chối (đơn COD quay về). */
  reportAppOrderNoShow: (
    appOrderId: string,
    reason: 'UNREACHABLE' | 'REFUSED',
    note?: string,
  ) =>
    request<{ ok: boolean; applied: boolean }>(
      `/app-orders/${encodeURIComponent(appOrderId)}/no-show`,
      { method: 'POST', body: { reason, note } },
    ),
  /** In lại phiếu bếp/tem cho đơn online. */
  reprintAppOrder: (appOrderId: string) =>
    request<{ ok: boolean }>(
      `/app-orders/${encodeURIComponent(appOrderId)}/reprint`,
      { method: 'POST' },
    ),

  // --- Giờ mở/đóng cửa ---
  getStoreHours: () => request<StoreHours>('/store/hours'),
  updateStoreHours: (body: {
    openTime?: string;
    closeTime?: string;
    override?: 'open' | 'closed' | 'auto';
  }) => request<StoreHours>('/store/hours', { method: 'PUT', body }),

  // --- Tích điểm (liên thông App) ---
  lookupLoyalty: (phone: string, amount: number) =>
    request<LoyaltyLookup>(
      `/loyalty/lookup?phone=${encodeURIComponent(phone)}&amount=${Math.round(amount)}`,
    ),
  promoPreview: (items: Array<{ productId: number; quantity: number }>, subtotal: number) =>
    request<{
      promo: { code: string; label: string; discount: number; cups: number } | null;
      hint?: string | null;
    }>(
      '/loyalty/promo-preview',
      { method: 'POST', body: { items, subtotal } },
    ),
  voucherOptions: (
    phone: string,
    items: Array<{ productId: number; quantity: number }>,
    subtotal: number,
    code?: string,
  ) =>
    request<{ vouchers: PosVoucher[]; byCode: PosVoucher | null }>('/loyalty/voucher-options', {
      method: 'POST',
      body: { phone, items, subtotal, code },
    }),
  setSessionCustomer: (
    sessionId: number,
    phone: string | null,
    usePoints: number,
    voucherId?: string | null,
  ) =>
    request<OrderSession>(`/loyalty/sessions/${sessionId}`, {
      method: 'POST',
      body: { phone: phone ?? '', usePoints, ...(voucherId ? { voucherId } : {}) },
    }),

  // --- Thanh toán ---
  payCash: (sessionId: number) =>
    request<OrderSession>(`/orders/${sessionId}/pay/cash`, { method: 'POST' }),
  // --- Máy in: sức khoẻ hàng đợi + in lại bill ---
  printHealth: () =>
    request<{
      pending: number;
      stuckCount: number;
      lastPrintedAt: string | null;
      agentAlive: boolean;
      stuckStamps?: number;
      oldestAt?: string | null;
      agentSeenAt?: string | null;
      agentRejectedAt?: string | null;
    }>('/print/health'),
  /** Gửi lại các lệnh in đang kẹt. */
  retryPrint: () =>
    request<{ retried: number; at: string }>('/print-queue/retry', { method: 'POST' }),
  /** Không in các lệnh đang kẹt nữa. */
  skipPrint: () => request<{ skipped: number }>('/print-queue/skip', { method: 'POST' }),

  reprintBill: (sessionId: number) =>
    request<{ ok: boolean }>(`/orders/${sessionId}/reprint`, { method: 'POST' }),

  confirmCash: (sessionId: number) =>
    request<OrderSession>(`/orders/${sessionId}/pay/cash/confirm`, {
      method: 'POST',
    }),
  createQr: (sessionId: number) =>
    request<QrInfo>(`/payments/${sessionId}/qr`, { method: 'POST' }),

  // --- Doanh thu ---
  getTodayRevenue: () => request<RevenueSummary>('/dashboard/revenue/today'),
  getMonthlyRevenue: () =>
    request<MonthlyRevenue>('/dashboard/revenue/month'),
  getRevenueCompare: () =>
    request<{
      today: number;
      yesterday: number;
      thisMonth: number;
      lastMonth: number;
    }>('/dashboard/revenue/compare'),
  getCashExpected: (date?: string) =>
    request<{ date: string; expected: number }>(
      `/dashboard/cash${date ? `?date=${encodeURIComponent(date)}` : ''}`,
    ),
  saveCashReconcile: (body: { date?: string; counted: number; note?: string }) =>
    request<CashReconcile>('/dashboard/cash', { method: 'POST', body }),
  getCashHistory: () =>
    request<CashReconcile[]>('/dashboard/cash/history'),

  // --- Hoàn tiền đơn CK đã trả bị huỷ ---
  getPendingRefunds: () => request<PendingRefund[]>('/refunds/pending'),
  getCompletedRefunds: () => request<CompletedRefund[]>('/refunds/completed'),
  completeRefund: (refundId: string, note?: string) =>
    request<{ ok: boolean }>('/refunds/complete', {
      method: 'POST',
      body: { refundId, note },
    }),
  rejectRefund: (refundId: string, reason: string) =>
    request<{ ok: boolean }>('/refunds/reject', {
      method: 'POST',
      body: { refundId, reason },
    }),
  getRefundReconcile: () =>
    request<{
      matched: number;
      onlyApp: Record<string, unknown>[];
      onlyPos: Record<string, unknown>[];
    }>('/refunds/reconcile'),
  getScheduledOrders: () => request<ScheduledOrder[]>('/app-orders/scheduled'),

  // --- Quản trị sản phẩm ---
  listProducts: () => request<AdminProduct[]>('/products'),

  // --- Topping / tùy chọn ---
  listOptions: () => request<AdminOption[]>('/options'),
  createOption: (body: { name: string; price: number; groupName?: string }) =>
    request<AdminOption>('/options', { method: 'POST', body }),
  updateOption: (
    id: number,
    body: { name?: string; price?: number; groupName?: string; isActive?: boolean },
  ) => request<AdminOption>(`/options/${id}`, { method: 'PATCH', body }),
  deleteOption: (id: number) =>
    request<AdminOption>(`/options/${id}`, { method: 'DELETE' }),
  restoreOption: (id: number) =>
    request<AdminOption>(`/options/${id}/restore`, { method: 'PATCH' }),
  getProductOptions: (productId: number) =>
    request<number[]>(`/options/product/${productId}`),
  setProductOptions: (productId: number, optionIds: number[]) =>
    request<{ productId: number; optionIds: number[] }>(
      `/options/product/${productId}`,
      { method: 'PUT', body: { optionIds } },
    ),
  deleteProduct: (id: number) =>
    request<{ ok: boolean; id: number }>(`/products/${id}`, {
      method: 'DELETE',
    }),
  /** Gửi multipart/form-data — KHÔNG tự đặt Content-Type để trình duyệt set boundary. */
  createProduct: async (form: FormData): Promise<AdminProduct> => {
    const res = await fetch(`${BASE_URL}/products`, {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      let message = `Lỗi ${res.status}`;
      try {
        const data = (await res.json()) as { message?: string | string[] };
        if (data?.message) {
          message = Array.isArray(data.message)
            ? data.message.join(', ')
            : data.message;
        }
      } catch {
        /* giữ message mặc định */
      }
      throw new ApiError(res.status, message);
    }
    return (await res.json()) as AdminProduct;
  },
  /** Sửa món — ảnh là tùy chọn (chỉ kèm field 'image' khi đổi ảnh). */
  updateProduct: async (id: number, form: FormData): Promise<AdminProduct> => {
    const res = await fetch(`${BASE_URL}/products/${id}`, {
      method: 'PATCH',
      body: form,
    });
    if (!res.ok) {
      let message = `Lỗi ${res.status}`;
      try {
        const data = (await res.json()) as { message?: string | string[] };
        if (data?.message) {
          message = Array.isArray(data.message)
            ? data.message.join(', ')
            : data.message;
        }
      } catch {
        /* giữ message mặc định */
      }
      throw new ApiError(res.status, message);
    }
    return (await res.json()) as AdminProduct;
  },
  restoreProduct: (id: number) =>
    request<{ ok: boolean; id: number }>(`/products/${id}/restore`, {
      method: 'PATCH',
    }),

  /** Bán / ẩn món riêng tại quầy hoặc riêng trên App. */
  setProductChannels: (id: number, body: { pos?: boolean; app?: boolean }) =>
    request<AdminProduct>(`/products/${id}/channels`, { method: 'PATCH', body }),

  // --- Quản trị danh mục ---
  listCategories: () => request<AdminCategory[]>('/categories'),
  createCategory: (body: { name: string; displayOrder?: number }) =>
    request<AdminCategory>('/categories', { method: 'POST', body }),
  updateCategory: (
    id: number,
    body: { name?: string; displayOrder?: number; isActive?: boolean },
  ) => request<AdminCategory>(`/categories/${id}`, { method: 'PATCH', body }),
  deleteCategory: (id: number) =>
    request<{ ok: boolean; id: number }>(`/categories/${id}`, {
      method: 'DELETE',
    }),

  // --- Quản trị bàn ---
  listTablesAdmin: () => request<AdminTable[]>('/tables/admin'),
  createTable: (body: { tableNumber: string; displayName?: string }) =>
    request<AdminTable>('/tables', { method: 'POST', body }),
  deleteTable: (id: number) =>
    request<{ ok: boolean; id: number }>(`/tables/${id}`, {
      method: 'DELETE',
    }),
  restoreTable: (id: number) =>
    request<{ ok: boolean; id: number }>(`/tables/${id}/restore`, {
      method: 'PATCH',
    }),

  // --- Cài đặt nhân viên ---
  changePin: (body: { currentPin: string; newPin: string; target?: 'staff' | 'admin' }) =>
    request<{ ok: boolean }>('/staff/change-pin', { method: 'POST', body }),

  // --- Quản trị tin tức (proxy sang App backend) ---
  listNewsAdmin: async (kind: NewsKind = 'NEWS'): Promise<NewsItem[]> => {
    const r = await request<any>(`/news?limit=50&kind=${kind}`);
    const items =
      (r && r.data && r.data.items) ?? (r && r.items) ?? (Array.isArray(r) ? r : []);
    return items as NewsItem[];
  },
  createNews: async (body: {
    kind?: NewsKind;
    title: string;
    summary: string | null;
    content: string;
    imageUrl: string | null;
    isPublished: boolean;
  }): Promise<NewsItem> => {
    const r = await request<any>('/news', { method: 'POST', body });
    return ((r && r.data) ?? r) as NewsItem;
  },
  updateNews: async (
    id: string,
    body: Partial<{
      title: string;
      summary: string | null;
      content: string;
      imageUrl: string | null;
      isPublished: boolean;
    }>,
  ): Promise<NewsItem> => {
    const r = await request<any>(`/news/${id}`, { method: 'PATCH', body });
    return ((r && r.data) ?? r) as NewsItem;
  },
  deleteNews: (id: string) =>
    request<unknown>(`/news/${id}`, { method: 'DELETE' }),
  uploadNewsImage: async (file: File): Promise<string> => {
    const form = new FormData();
    form.append('image', file);
    const res = await fetch(`${BASE_URL}/news/image`, {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      let message = `Lỗi ${res.status}`;
      try {
        const data = (await res.json()) as { message?: string | string[] };
        if (data?.message) {
          message = Array.isArray(data.message)
            ? data.message.join(', ')
            : data.message;
        }
      } catch {
        /* giữ message mặc định */
      }
      throw new ApiError(res.status, message);
    }
    const json = (await res.json()) as { url?: string };
    if (!json.url) throw new ApiError(500, 'Upload ảnh không trả URL');
    return json.url;
  },
  // --- Quản trị voucher (proxy sang App backend) ---
  listVouchers: async (): Promise<VoucherItem[]> => {
    const r = await request<any>('/vouchers?limit=100');
    const items =
      (r && r.data && r.data.items) ?? (r && r.items) ?? (Array.isArray(r) ? r : []);
    return items as VoucherItem[];
  },
  createVoucher: async (body: {
    code: string;
    name: string;
    type: string;
    discountValue: number;
    minOrderValue?: number;
    maxDiscountAmount?: number;
    totalUsageLimit?: number;
    perUserLimit?: number;
    startDate: string;
    endDate: string;
    isPublic?: boolean;
    channel?: VoucherChannel;
  }): Promise<VoucherItem> => {
    const r = await request<any>('/vouchers', { method: 'POST', body });
    return ((r && r.data) ?? r) as VoucherItem;
  },

  // --- Quản trị Trái cây (proxy sang App backend) ---
  listFruits: async (): Promise<FruitProduct[]> => {
    const r = await request<any>(
      `/fruits?category=${encodeURIComponent('Trái cây gọt sẵn')}&limit=1000`,
    );
    const items =
      (r && r.items) ?? (r && r.data && r.data.items) ?? (Array.isArray(r) ? r : []);
    return items as FruitProduct[];
  },
  createFruit: (body: {
    name: string;
    category: string;
    price: number;
    displayOrder?: number;
    isAvailable?: boolean;
    calories?: number;
    healthTags?: string[];
    isSeasonal?: boolean;
    options: FruitOption[];
  }) => request<FruitProduct>('/fruits', { method: 'POST', body }),
  updateFruit: (
    id: string,
    body: Partial<{
      name: string;
      price: number;
      isAvailable: boolean;
      options: FruitOption[];
      calories: number;
      healthTags: string[];
      isSeasonal: boolean;
    }>,
  ) => request<FruitProduct>(`/fruits/${id}`, { method: 'PATCH', body }),
  deleteFruit: (id: string) =>
    request<{ ok: boolean; id: string }>(`/fruits/${id}`, { method: 'DELETE' }),

  // --- Lịch sử bill (quầy + bàn + app) ---
  listBills: (limit = 200, opts?: { date?: string; month?: string }) => {
    const p = new URLSearchParams({ limit: String(limit) });
    if (opts?.date) p.set('date', opts.date);
    if (opts?.month) p.set('month', opts.month);
    return request<Bill[]>(`/bills?${p.toString()}`);
  },

  // --- Đánh giá món (App đẩy sang) ---
  /** Đánh giá XẤU (<= 3 sao): app không hiện, quán xem & xử lý. */
  negativeReviews: (status: 'open' | 'all' = 'open') =>
    request<NegativeReview[]>(`/reviews/negative?status=${status}`),
  negativeReviewCount: () =>
    request<{ open: number }>('/reviews/negative/count'),
  setReviewHandled: (id: string, handled: boolean, note?: string) =>
    request<{ ok: boolean }>(`/reviews/${encodeURIComponent(id)}/handled`, {
      method: 'POST',
      body: { handled, note },
    }),
  reviewsSummary: () =>
    request<{
      total: number;
      avgStars: number;
      openNegative?: number;
      perProduct: {
        productId: string;
        productName: string | null;
        avgStars: number;
        count: number;
      }[];
      recent: {
        productId: string;
        productName: string | null;
        stars: number;
        comment: string | null;
        createdAt: string;
      }[];
    }>('/reviews/summary'),

  // --- Thống kê nâng cao ---
  analyticsSummary: (days = 30) =>
    request<{
      days: number;
      totalRevenue: number;
      totalOrders: number;
      avgOrder: number;
      revenueTrend: { date: string; revenue: number; orders: number }[];
      peakHours: { hour: number; orders: number }[];
      bestSellers: { name: string; qty: number }[];
    }>(`/analytics/summary?days=${days}`),
};