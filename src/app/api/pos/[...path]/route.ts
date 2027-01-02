// ============================================================
//  POS FRONTEND  src/app/api/pos/[...path]/route.ts
//  >> FILE MỚI — Proxy (BFF) mọi lời gọi API sang backend POS.
// ============================================================
//
//  Vì sao: backend POS trước đây MỞ (không auth). Nay:
//   1. Backend yêu cầu header `x-pos-secret` (PosSecretGuard) -> KHÔNG gọi
//      thẳng được từ trình duyệt/ngoài.
//   2. Proxy này (chạy phía SERVER Next.js) tự thêm secret rồi chuyển tiếp,
//      nên secret KHÔNG lộ ra client.
//   3. Với route QUẢN TRỊ (products, options, vouchers...) proxy kiểm tra
//      cookie đăng nhập `staff_session` trước khi cho qua.
//   4. Route khách (menu, đặt món tại bàn, thanh toán) không cần cookie.
//
//  ENV cần đặt (phía SERVER, KHÔNG phải NEXT_PUBLIC):
//   - POS_PROXY_SECRET : trùng với backend.
//   - POS_BACKEND_URL  : URL backend (gồm /api). Không đặt -> dùng NEXT_PUBLIC_API_URL.
//   - STAFF_SESSION_TOKEN / ADMIN_SESSION_TOKEN : (đã có) để kiểm cookie.

import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';

const BACKEND =
  process.env.POS_BACKEND_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  'http://localhost:4000/api';
const SECRET = process.env.POS_PROXY_SECRET ?? '';

// Nhóm route CHỈ nhân viên/admin (yêu cầu cookie đăng nhập). Các route khác
// (menu, orders, payments, store GET...) vẫn cần secret nhưng không cần cookie
// vì khách dùng chung.
const ADMIN_PREFIXES = [
  'products',
  'categories',
  'options',
  'vouchers',
  'news',
  'fruits',
  'analytics',
  'bills',
  'dashboard',
  'staff',
  'reviews',
  'app-orders',
  'print',
  'print-queue', // in lại / bỏ qua lệnh in đang kẹt
  'refunds',
  'tables/admin',
  'open-orders', // nhiều đơn mở tại quầy, tách đơn: chỉ nhân viên
  'loyalty', // tra điểm theo SĐT: chỉ nhân viên
];

function isAdminPath(path: string): boolean {
  return ADMIN_PREFIXES.some(
    (p) => path === p || path.startsWith(`${p}/`),
  );
}

// Route CHỈ ADMIN (nhân viên KHÔNG được): sửa giờ mở cửa, đổi PIN.
const ADMIN_ONLY: { path: string; methods: string[] }[] = [
  { path: 'store/hours', methods: ['PUT', 'PATCH', 'POST'] },
  { path: 'staff/change-pin', methods: ['POST', 'PATCH', 'PUT'] },
];
function isAdminOnly(path: string, method: string): boolean {
  return ADMIN_ONLY.some(
    (a) =>
      (path === a.path || path.startsWith(`${a.path}/`)) &&
      a.methods.includes(method),
  );
}

async function handle(
  req: NextRequest,
  ctx: { params: Promise<{ path?: string[] }> | { path?: string[] } },
): Promise<NextResponse> {
  const params = await Promise.resolve(ctx.params);
  const path = (params?.path ?? []).join('/');
  const search = req.nextUrl.search;

  const method = req.method.toUpperCase();

  // Đọc cookie phiên 1 lần -> xác định vai trò (chặn + forward cho backend).
  const store = await cookies();
  const cookie = store.get('staff_session')?.value;
  const role =
    cookie === process.env.ADMIN_SESSION_TOKEN
      ? 'admin'
      : cookie && cookie === process.env.STAFF_SESSION_TOKEN
        ? 'staff'
        : null;

  // [Chỉ ADMIN] sửa giờ mở cửa / đổi PIN.
  if (isAdminOnly(path, method)) {
    if (role !== 'admin') {
      return NextResponse.json(
        { message: 'Chỉ quản trị viên mới được thao tác này' },
        { status: 403 },
      );
    }
  } else if (isAdminPath(path)) {
    // Route quản trị -> cần đăng nhập (nhân viên hoặc admin).
    if (process.env.STAFF_SESSION_TOKEN && !role) {
      return NextResponse.json({ message: 'Chưa đăng nhập' }, { status: 401 });
    }
  }

  const headers = new Headers();
  const ct = req.headers.get('content-type');
  if (ct) headers.set('content-type', ct);
  if (SECRET) headers.set('x-pos-secret', SECRET);
  if (role) headers.set('x-pos-user', role);

  const hasBody = method !== 'GET' && method !== 'HEAD';
  const body = hasBody ? Buffer.from(await req.arrayBuffer()) : undefined;

  let backendRes: Response;
  try {
    backendRes = await fetch(`${BACKEND}/${path}${search}`, {
      method,
      headers,
      body,
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json(
      { message: 'Không kết nối được máy chủ POS' },
      { status: 502 },
    );
  }

  const buf = Buffer.from(await backendRes.arrayBuffer());
  const outHeaders = new Headers();
  const resCt = backendRes.headers.get('content-type');
  if (resCt) outHeaders.set('content-type', resCt);
  return new NextResponse(buf, {
    status: backendRes.status,
    headers: outHeaders,
  });
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const PUT = handle;
export const DELETE = handle;
