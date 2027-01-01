// ============================================================
//  POS FRONTEND  src/types/index.ts
//  >> CHEP DE (VoucherItem them max_discount_amount)
// ============================================================

// ==================================================================
//  POS FRONTEND  (Next.js)
//  Dat tai:  src/types/index.ts
//  >> CHEP DE (thay file co san)
// ==================================================================

// ===== Khớp với view trả về từ backend (Phần 2) =====

export type OrderStatus = 'UNPAID' | 'PENDING_CASH' | 'PAID' | 'CANCELLED';
export type PaymentMethod = 'CASH' | 'BANK_TRANSFER';
export type OrderChannel = 'TABLE_QR' | 'COUNTER_POS';

// --- Menu ---
export interface MenuOption {
  id: number;
  name: string;
  price: number;
  groupName: string | null;
}
export interface MenuProduct {
  id: number;
  name: string;
  shortName: string | null;
  sizeLabel?: string | null; // '700ml'
  price: number;
  imageUrl: string | null;
  isAvailable: boolean;
  options: MenuOption[];
}
export interface MenuCategory {
  id: number;
  name: string;
  products: MenuProduct[];
}
export interface Menu {
  categories: MenuCategory[];
}

export interface TableInfo {
  id: number;
  tableNumber: string;
  displayName: string | null;
  status: 'EMPTY' | 'OCCUPIED';
}

// --- Đơn hàng ---
export interface Topping {
  id: number;
  optionId: number | null;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}
export interface OrderLine {
  id: number;
  productId: number | null;
  name: string;
  unitPrice: number;
  quantity: number;
  note: string | null;
  toppings: Topping[];
  lineTotal: number;
  /** Đã gửi pha chế. */
  sent?: boolean;
}
export interface OrderSession {
  id: number;
  orderCode: string;
  tableId: number | null;
  tableNumber: string | null;
  channel: OrderChannel;
  status: OrderStatus;
  paymentMethod: PaymentMethod | null;
  lines: OrderLine[];
  /** Tổng tiền hàng (chưa trừ điểm). */
  subtotal?: number;
  /** Số khách phải trả (đã trừ phần giảm bằng điểm). */
  total: number;
  /** Tiền chuyển khoản đã nhận (khách trả từng phần). */
  received?: number;
  /** Tên gợi nhớ: "Bàn 4", "Chị Lan"... */
  label?: string | null;
  qrPrinted?: boolean;
  loyalty?: SessionLoyalty;
  createdAt: string;
}

/** 1 đơn chưa trả tiền trên thanh "Đơn đang mở". */
export interface OpenOrder {
  id: number;
  orderCode: string;
  label: string | null;
  tableNumber: string | null;
  channel: OrderChannel;
  status: OrderStatus;
  total: number;
  received: number;
  itemCount: number;
  unsentCount: number;
  qrPrinted: boolean;
  summary: string;
  createdAt: string;
}

/** Khách tích điểm gắn với đơn. */
export interface SessionLoyalty {
  customerPhone: string | null;
  customerPhoneMasked: string | null;
  customerRegistered: boolean;
  customerName: string | null;
  pointsUsed: number;
  pointsDiscount: number;
  pointsEarned: number | null;
  pointsBalance: number | null;
  promoLabel?: string | null;
  promoDiscount?: number;
  voucherId?: string | null;
}

/** Voucher trong ví App của khách, tính sẵn cho giỏ hiện tại. */
export interface PosVoucher {
  id: string;
  code: string;
  name: string;
  label: string;
  discount: number;
  reason: string | null; // lý do không dùng được (null = dùng được)
  expiresAt: string | null;
}

/** Nơi dùng voucher. */
export type VoucherChannel = 'BOTH' | 'APP' | 'POS';

/** Kết quả tra SĐT tích điểm (GET /loyalty/lookup). */
export interface LoyaltyLookup {
  phone: string;
  phoneDisplay: string;
  registered: boolean;
  name: string | null;
  balance: number;
  pointValue: number;
  pointsRate: number;
  maxRedeemPercent: number;
  maxUsable: number;
}

/** Input thêm món (gửi lên POST /orders/:id/items) */
export interface AddItemInput {
  productId: number;
  quantity: number;
  note?: string;
  options?: { optionId: number }[];
}

// --- VietQR ---
export interface QrInfo {
  orderCode: string;
  amount: number;
  bankBin: string;
  accountNo: string;
  accountName: string;
  qrPayload: string; // chuỗi EMVCo để render QR
  qrImageUrl: string; // link ảnh QR tiện dụng
}

// --- Giờ mở/đóng cửa (cấu hình từ admin, lưu ở App) ---
export interface StoreHours {
  isOpen: boolean;
  openTime: string; // 'HH:MM'
  closeTime: string; // 'HH:MM'
  manualOverride: boolean | null; // null=tự động, true=ép mở, false=tạm đóng
  timezone: string;
}

// --- Doanh thu ---
export interface RevenueSummary {
  date: string;
  total: number;
  totalCash: number;
  totalTransfer: number;
  /** Phần doanh thu từ đơn online (App), đã gộp trong `total`. */
  appTotal: number;
}

export interface MonthlyRevenue {
  /** Tháng theo giờ VN, dạng YYYY-MM. */
  month: string;
  total: number;
  totalCash: number;
  totalTransfer: number;
  appTotal: number;
  orderCount: number;
}

// --- Cảnh báo đòi tiền mặt (POS) ---
export interface PendingCashAlert {
  sessionId: number;
  orderCode: string;
  tableNumber: string | null;
  amount: number;
}

// --- Quản trị sản phẩm ---
export interface AdminProduct {
  id: number;
  name: string;
  shortName: string | null;
  sizeLabel?: string | null;
  price: number;
  imageUrl: string | null;
  isAvailable: boolean;
  isActive: boolean;
  /** Đang bán tại quầy / trên App. */
  sellPos: boolean;
  sellApp: boolean;
  categoryId: number;
  categoryName?: string;
}

// --- Quản trị voucher ---
export interface VoucherItem {
  id: string;
  channel?: VoucherChannel;
  code: string;
  name: string;
  type: string;
  discount_value: string | number;
  min_order_value: string | number;
  max_discount_amount: string | number | null;
  total_usage_limit: number | null;
  total_used_count: number;
  per_user_limit: number;
  start_date: string;
  end_date: string;
  status: string;
}

// --- Quản trị tin tức ---
/** NEWS = sự kiện/tin tức, ABOUT = bài giới thiệu quán trên app. */
export type NewsKind = 'NEWS' | 'ABOUT';

export interface NewsItem {
  id: string;
  kind?: NewsKind;
  title: string;
  summary: string | null;
  content: string;
  imageUrl: string | null;
  isPublished: boolean;
  publishedAt: string | null;
}

// --- Quản trị topping/tùy chọn ---
export interface AdminOption {
  id: number;
  name: string;
  price: number;
  groupName: string | null;
  isActive: boolean;
}

// --- Quản trị bàn ---
export interface AdminTable {
  id: number;
  tableNumber: string;
  displayName: string | null;
  status: 'EMPTY' | 'OCCUPIED';
  isActive: boolean;
}

// --- Đơn online từ App F&B ---
export type PrepStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'IN_PROGRESS'
  | 'READY'
  | 'DELIVERING'
  | 'DELIVERED'
  | 'CANCELLED';
export type AppFulfillment = 'DELIVERY' | 'PICKUP';
export type AppPaymentMethod = 'COD' | 'BANK_QR';

export interface AppOrderItem {
  posProductId?: number | null;
  name: string;
  quantity: number;
  unitPrice: number;
  note?: string | null;
}
export interface AppOrder {
  id: number;
  appOrderId: string;
  orderCode: string;
  fulfillment: AppFulfillment;
  paymentMethod: AppPaymentMethod;
  paymentStatus: 'PENDING' | 'PAID';
  customerName: string | null;
  customerPhone: string | null;
  customerAddress: string | null;
  items: AppOrderItem[];
  totalAmount: number;
  prepStatus: PrepStatus;
  note: string | null;
  receivedAt: string;
  scheduledFor: string | null;
}

// ===== Sự kiện Socket.io (server -> client), khớp realtime.events.ts =====
export const SOCKET_EVENTS = {
  ORDER_CREATED: 'order:created',
  ORDER_UPDATED: 'order:updated',
  ORDER_PENDING_CASH: 'order:pending_cash',
  ORDER_PAID: 'order:paid',
  REVENUE_UPDATED: 'revenue:updated',
  APP_ORDER_INCOMING: 'app_order:incoming',
  APP_ORDER_STATUS: 'app_order:status',
  APP_ORDER_CANCELLED: 'app_order:cancelled',
} as const;

export interface OrderUpdatedEvent {
  sessionId: number;
}
export interface OrderPendingCashEvent {
  sessionId: number;
  orderCode: string;
  tableNumber: string | null;
  amount: number;
}
export interface OrderPaidEvent {
  sessionId: number;
  tableNumber: string | null;
  paymentMethod: PaymentMethod;
  orderCode?: string;
  label?: string | null;
  amount?: number;
  overpaid?: number;
}

export interface AppOrderIncomingEvent {
  id: number;
  appOrderId: string;
  orderCode: string;
  fulfillment: AppFulfillment;
  total: number;
  customerName: string | null;
  itemCount: number;
}
export interface AppOrderStatusEvent {
  id: number;
  appOrderId: string;
  orderCode: string;
  prepStatus: PrepStatus;
  paymentStatus: 'PENDING' | 'PAID';
}
export interface AppOrderCancelledEvent {
  id: number;
  appOrderId: string;
  orderCode: string;
}