const TOKEN_KEY = "bookfriend_admin_token";
const USER_KEY = "bookfriend_admin_user";

export type AdminUser = {
  id: number;
  username: string;
  displayName: string;
  role: string;
  status?: string;
  mustChangePassword: boolean;
  lastLoginAt?: string | null;
  tokenVersion?: number;
  createdAt?: string;
};

export type PageResult<T> = {
  items: T[];
  page: number;
  size: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
};

export type Product = {
  id: number;
  sku: string;
  name: string;
  kind: string;
  tokenAmount: number;
  priceCents: number;
  status: string;
  createdAt: string;
  updatedAt: string;
};

export type FlashSaleActivity = {
  id: number;
  productId: number;
  name: string;
  discountBp: number;
  quota: number;
  sold: number;
  remaining: number;
  perUserLimit: number;
  paymentTimeoutMinutes: number;
  startsAt: string;
  endsAt: string;
  status: string;
  effectiveStatus: string;
  progressBp: number;
  activeOrders: number;
  releasedCount: number;
  timeoutReleasedCount: number;
};

export type PricingRule = {
  id: number;
  provider: string;
  model: string;
  inputCreditsPerK: number;
  outputCreditsPerK: number;
  reasoningCreditsPerK: number;
  cachedCreditsPerK: number;
  effectiveFrom: string;
  active: boolean;
  createdAt: string;
};

export type OrderSummary = {
  id: number;
  orderNo: string;
  userId: number;
  productId: number;
  quantity: number;
  amountCents: number;
  status: string;
  createdAt: string;
  paidAt: string | null;
  fulfilledAt: string | null;
  closedAt: string | null;
  refundedAt: string | null;
  expiresAt: string | null;
};

export type Payment = {
  id: number;
  paymentNo: string;
  orderId: number;
  userId: number;
  amountCents: number;
  refundedCents: number;
  channel: string;
  status: string;
  externalTxnId: string | null;
  succeededAt: string | null;
  failedReason: string | null;
  createdAt: string;
};

export type Refund = {
  id: number;
  refundNo: string;
  orderId: number;
  amountCents: number;
  status: string;
  succeededAt: string | null;
};

export type AuditRecord = {
  id: number;
  actorType: string;
  actorId: number;
  action: string;
  targetType: string;
  targetId: number;
  requestId: string | null;
  detailJson: string | null;
  createdAt: string;
};

export type UsageRecord = {
  reservationNo: string;
  userId: number;
  sessionId: string;
  jobType: string;
  reservedCredits: number;
  actualCredits: number;
  unbilledCredits: number;
  status: string;
  createdAt: string;
  settledAt: string | null;
};

export type OpsSummary = {
  outboxNew: number;
  outboxDead: number;
  consumedEvents: number;
  latestReconStatus: string;
};

export type ArchiveManifest = {
  id: number;
  archiveType: string;
  filePath: string;
  rowCount: number;
  sha256: string;
  sizeBytes: number;
  createdAt: string;
};

export type DltMessage = {
  topic: string;
  partition: number;
  offset: number;
  key: string | null;
  value: string | null;
};

export class AdminApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
    this.code = code;
  }
}

export function getAdminToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getAdminUser(): AdminUser | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AdminUser;
  } catch {
    return null;
  }
}

function saveSession(token: string, user: AdminUser): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAdminSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  window.dispatchEvent(new Event("bf-admin-session-cleared"));
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  tokenOverride?: string | null,
): Promise<T> {
  const token = tokenOverride ?? getAdminToken();
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  let response: Response;
  try {
    response = await fetch(path, { ...init, headers });
  } catch {
    throw new AdminApiError("网络请求失败，请稍后重试", 0, "NETWORK");
  }
  if (response.status === 204) {
    return undefined as T;
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const error = (data ?? {}) as {
      message?: string;
      detail?: string;
      code?: string;
      requestId?: string;
    };
    if (response.status === 401 && token) {
      const detail = error.detail ?? "";
      if (error.code === "UNAUTHORIZED" || detail.includes("token_version_revoked")) {
        clearAdminSession();
      }
    }
    const detail = error.detail ? `：${error.detail}` : "";
    const message = error.message
      ? `${error.message}${detail}`
      : `请求失败（${response.status}）`;
    throw new AdminApiError(message, response.status, error.code ?? `HTTP_${response.status}`);
  }
  return data as T;
}

export async function adminLogin(username: string, password: string): Promise<AdminUser> {
  const result = await request<{
    accessToken: string;
    user: AdminUser;
  }>(
    "/api/auth/login",
    {
      method: "POST",
      body: JSON.stringify({ username, password }),
    },
    null,
  );
  if (result.user.role !== "ADMIN" && result.user.role !== "SUPPORT") {
    throw new AdminApiError("当前账号没有管理后台访问权限", 403, "FORBIDDEN");
  }
  saveSession(result.accessToken, result.user);
  return result.user;
}

export async function adminLogout(): Promise<void> {
  try {
    await request<void>("/api/auth/logout", { method: "POST" });
  } finally {
    clearAdminSession();
  }
}

export async function changeOwnPassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  await request<void>("/api/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function fetchOpsSummary(): Promise<OpsSummary> {
  return request<OpsSummary>("/commerce/admin/ops/summary");
}

export async function fetchUsers(params: {
  username?: string;
  role?: string;
  status?: string;
  page?: number;
  size?: number;
} = {}): Promise<PageResult<AdminUser>> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "" && value !== null) query.set(key, String(value));
  }
  return request<PageResult<AdminUser>>(`/commerce/admin/users?${query.toString()}`);
}

export async function updateUser(
  id: number,
  body: { displayName?: string; role?: string; status?: string },
): Promise<AdminUser> {
  return request<AdminUser>(`/commerce/admin/users/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export async function resetUserPassword(id: number, newPassword: string): Promise<void> {
  await request<void>(`/commerce/admin/users/${id}/reset-password`, {
    method: "POST",
    body: JSON.stringify({ newPassword }),
  });
}

export async function fetchProducts(): Promise<Product[]> {
  return request<Product[]>("/commerce/admin/products");
}

export async function createProduct(body: {
  sku: string;
  name: string;
  tokenAmount: number;
  priceCents: number;
}): Promise<Product> {
  return request<Product>("/commerce/admin/products", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function updateProduct(
  id: number,
  body: { name?: string; priceCents?: number; status?: string },
): Promise<Product> {
  return request<Product>(`/commerce/admin/products/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export async function fetchActivities(): Promise<FlashSaleActivity[]> {
  return request<FlashSaleActivity[]>("/commerce/admin/flashsales");
}

export async function createActivity(body: {
  productId: number;
  name: string;
  discountBp: number;
  quota: number;
  perUserLimit: number;
  startsAt: string;
  endsAt: string;
  paymentTimeoutMinutes?: number;
}): Promise<FlashSaleActivity> {
  return request<FlashSaleActivity>("/commerce/admin/flashsales", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function updateActivity(
  id: number,
  body: Partial<{
    name: string;
    discountBp: number;
    quota: number;
    perUserLimit: number;
    paymentTimeoutMinutes: number;
    startsAt: string;
    endsAt: string;
  }>,
): Promise<FlashSaleActivity> {
  return request<FlashSaleActivity>(`/commerce/admin/flashsales/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export async function endActivity(id: number): Promise<FlashSaleActivity> {
  return request<FlashSaleActivity>(`/commerce/admin/flashsales/${id}/end`, {
    method: "POST",
  });
}

export async function reconcileActivity(id: number): Promise<{
  activityId: number;
  repaired: boolean;
  redisBefore: number | null;
  dbRemaining: number;
  redisUnavailable: boolean;
}> {
  return request(`/commerce/admin/flashsales/${id}/reconcile`, { method: "POST" });
}

export async function rebuildActivityCache(id: number): Promise<FlashSaleActivity> {
  return request<FlashSaleActivity>(`/commerce/admin/flashsales/${id}/rebuild-cache`, {
    method: "POST",
  });
}

export async function fetchPricingRules(): Promise<PricingRule[]> {
  return request<PricingRule[]>("/commerce/admin/pricing-rules");
}

export async function createPricingRule(body: {
  provider: string;
  model: string;
  inputCreditsPerK: number;
  outputCreditsPerK: number;
  reasoningCreditsPerK: number;
  cachedCreditsPerK: number;
  effectiveFrom: string;
  active?: boolean;
}): Promise<PricingRule> {
  return request<PricingRule>("/commerce/admin/pricing-rules", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function deactivatePricingRule(id: number): Promise<PricingRule> {
  return request<PricingRule>(`/commerce/admin/pricing-rules/${id}/deactivate`, {
    method: "POST",
  });
}

export async function fetchOrders(params: {
  userId?: number;
  orderNo?: string;
  status?: string;
  page?: number;
  size?: number;
} = {}): Promise<PageResult<OrderSummary>> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "" && value !== null) query.set(key, String(value));
  }
  return request<PageResult<OrderSummary>>(`/commerce/admin/orders?${query.toString()}`);
}

export async function fetchPayments(params: {
  orderId?: number;
  paymentNo?: string;
  status?: string;
  page?: number;
  size?: number;
} = {}): Promise<PageResult<Payment>> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "" && value !== null) query.set(key, String(value));
  }
  return request<PageResult<Payment>>(`/commerce/admin/payments?${query.toString()}`);
}

export async function fetchRefunds(params: {
  orderId?: number;
  status?: string;
  page?: number;
  size?: number;
} = {}): Promise<PageResult<Refund>> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "" && value !== null) query.set(key, String(value));
  }
  return request<PageResult<Refund>>(`/commerce/admin/refunds?${query.toString()}`);
}

export async function fetchAudit(params: {
  action?: string;
  targetType?: string;
  targetId?: number;
  page?: number;
  size?: number;
} = {}): Promise<PageResult<AuditRecord>> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "" && value !== null) query.set(key, String(value));
  }
  return request<PageResult<AuditRecord>>(`/commerce/admin/audit?${query.toString()}`);
}

export async function fetchUsage(params: {
  userId?: number;
  status?: string;
  page?: number;
  size?: number;
} = {}): Promise<
  PageResult<UsageRecord> & {
    summary: {
      totalReservations: number;
      totalReservedCredits: number;
      totalActualCredits: number;
      totalUnbilledCredits: number;
    };
  }
> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "" && value !== null) query.set(key, String(value));
  }
  return request(`/commerce/admin/usage?${query.toString()}`);
}

export async function fetchArchiveManifests(type?: string): Promise<ArchiveManifest[]> {
  const query = new URLSearchParams();
  if (type) query.set("type", type);
  return request<ArchiveManifest[]>(`/commerce/admin/archive/manifests?${query.toString()}`);
}

export async function runArchive(): Promise<{ archivedRows: number }> {
  return request<{ archivedRows: number }>("/commerce/admin/archive/run", { method: "POST" });
}

export async function exportBusinessArchive(beforeDays: number): Promise<{
  exported: boolean;
  manifest: ArchiveManifest | null;
}> {
  return request(`/commerce/admin/archive/export-business?beforeDays=${beforeDays}`, {
    method: "POST",
  });
}

export async function fetchDlt(limit = 20): Promise<DltMessage[]> {
  return request<DltMessage[]>(`/commerce/admin/mq/dlt?limit=${limit}`);
}

export async function replayDlt(limit = 100): Promise<{ replayed: number }> {
  return request<{ replayed: number }>(`/commerce/admin/mq/dlt/replay?limit=${limit}`, {
    method: "POST",
  });
}
