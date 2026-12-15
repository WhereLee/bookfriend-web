import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  AdminApiError,
  adminLogin,
  adminLogout,
  changeOwnPassword,
  clearAdminSession,
  createActivity,
  createPricingRule,
  createProduct,
  deactivatePricingRule,
  endActivity,
  exportBusinessArchive,
  fetchActivities,
  fetchArchiveManifests,
  fetchAudit,
  fetchDlt,
  fetchOpsSummary,
  fetchOrders,
  fetchPayments,
  fetchPricingRules,
  fetchProducts,
  fetchRefunds,
  fetchUsage,
  fetchUsers,
  getAdminUser,
  getAdminToken,
  rebuildActivityCache,
  reconcileActivity,
  replayDlt,
  resetUserPassword,
  runArchive,
  updateActivity,
  updateProduct,
  updateUser,
  type AdminUser,
  type ArchiveManifest,
  type AuditRecord,
  type DltMessage,
  type FlashSaleActivity,
  type OrderSummary,
  type Payment,
  type PricingRule,
  type Product,
  type Refund,
  type UsageRecord,
} from "./adminApi";

type TabKey =
  | "overview"
  | "users"
  | "products"
  | "flashsales"
  | "pricing"
  | "orders"
  | "payments"
  | "refunds"
  | "usage"
  | "audit";

const TABS: { key: TabKey; label: string }[] = [
  { key: "overview", label: "总览与运维" },
  { key: "users", label: "用户与角色" },
  { key: "products", label: "商品" },
  { key: "flashsales", label: "秒杀活动" },
  { key: "pricing", label: "定价规则" },
  { key: "orders", label: "订单" },
  { key: "payments", label: "支付" },
  { key: "refunds", label: "退款" },
  { key: "usage", label: "用量" },
  { key: "audit", label: "审计日志" },
];

function formatMoney(cents: number): string {
  return `¥${(cents / 100).toFixed(2)}`;
}

function formatTime(value: string | null | undefined): string {
  if (!value) return "—";
  const normalized = /Z$|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN", { hour12: false });
}

function toUtcLocalString(date: Date): string {
  return date.toISOString().slice(0, 19);
}

function errorMessage(error: unknown): string {
  if (error instanceof AdminApiError || error instanceof Error) return error.message;
  return "操作失败";
}

function Notice({ kind, children }: { kind: "error" | "ok"; children: ReactNode }) {
  return <div className={`admin-notice admin-notice-${kind}`}>{children}</div>;
}

function Section({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="admin-panel">
      <header className="admin-panel-head">
        <div>
          <h2>{title}</h2>
          {description ? <p>{description}</p> : null}
        </div>
        {actions ? <div className="admin-actions">{actions}</div> : null}
      </header>
      {children}
    </section>
  );
}

function Pager({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="admin-pager">
      <button
        className="ghost-button"
        disabled={page <= 0}
        onClick={() => onChange(page - 1)}
      >
        上一页
      </button>
      <span>
        第 {page + 1} / {totalPages} 页
      </span>
      <button
        className="ghost-button"
        disabled={page + 1 >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        下一页
      </button>
    </div>
  );
}

function LoginView({ onSuccess }: { onSuccess: (user: AdminUser) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const mutation = useMutation({
    mutationFn: () => adminLogin(username.trim(), password),
    onSuccess: (user) => {
      setError("");
      onSuccess(user);
    },
    onError: (err) => setError(errorMessage(err)),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    mutation.mutate();
  };
  return (
    <main className="admin-login-page">
      <form className="admin-login-card" onSubmit={submit}>
        <p className="library-kicker">Bookfriend Platform</p>
        <h1>管理后台</h1>
        <p className="admin-muted">使用平台管理员或客服账号登录。</p>
        {error ? <Notice kind="error">{error}</Notice> : null}
        <label>
          用户名
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            required
          />
        </label>
        <label>
          密码
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        <button className="primary-button" type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "登录中..." : "登录"}
        </button>
      </form>
    </main>
  );
}

function ForcePasswordChange({ user }: { user: AdminUser }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const mutation = useMutation({
    mutationFn: () => changeOwnPassword(currentPassword, newPassword),
    onSuccess: () => {
      clearAdminSession();
      window.location.reload();
    },
    onError: (err) => setError(errorMessage(err)),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (newPassword.length < 10) {
      setError("新密码至少 10 位，包含字母和数字");
      return;
    }
    setError("");
    setMessage("");
    mutation.mutate();
  };
  return (
    <main className="admin-login-page">
      <form className="admin-login-card" onSubmit={submit}>
        <p className="library-kicker">首次登录</p>
        <h1>请修改初始密码</h1>
        <p className="admin-muted">账号 {user.username} 需要修改密码后才能继续。</p>
        {error ? <Notice kind="error">{error}</Notice> : null}
        {message ? <Notice kind="ok">{message}</Notice> : null}
        <label>
          当前密码
          <input
            type="password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            required
          />
        </label>
        <label>
          新密码
          <input
            type="password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            required
          />
        </label>
        <button className="primary-button" type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "提交中..." : "修改并重新登录"}
        </button>
      </form>
    </main>
  );
}

function OverviewTab() {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState("");
  const [beforeDays, setBeforeDays] = useState(180);
  const summary = useQuery({ queryKey: ["admin", "ops"], queryFn: fetchOpsSummary });
  const manifests = useQuery({ queryKey: ["admin", "archive"], queryFn: () => fetchArchiveManifests() });
  const dlt = useQuery({ queryKey: ["admin", "dlt"], queryFn: () => fetchDlt(10) });
  const archiveRun = useMutation({
    mutationFn: runArchive,
    onSuccess: (result) => {
      setMessage(`已归档 ${result.archivedRows} 行`);
      void queryClient.invalidateQueries({ queryKey: ["admin", "archive"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "ops"] });
    },
    onError: (err) => setMessage(errorMessage(err)),
  });
  const exportBusiness = useMutation({
    mutationFn: () => exportBusinessArchive(beforeDays),
    onSuccess: (result) => {
      setMessage(
        result.exported && result.manifest
          ? `已导出业务归档：${result.manifest.filePath}（${result.manifest.rowCount} 单）`
          : "没有符合条件的已结束订单",
      );
      void queryClient.invalidateQueries({ queryKey: ["admin", "archive"] });
    },
    onError: (err) => setMessage(errorMessage(err)),
  });
  const replay = useMutation({
    mutationFn: () => replayDlt(100),
    onSuccess: (result) => setMessage(`已重放 ${result.replayed} 条 DLT 消息`),
    onError: (err) => setMessage(errorMessage(err)),
  });
  const ops = summary.data;
  return (
    <div className="admin-tab-content">
      {message ? <Notice kind="ok">{message}</Notice> : null}
      {summary.error ? <Notice kind="error">{errorMessage(summary.error)}</Notice> : null}
      <div className="admin-stats">
        <div className="admin-stat"><span>待投递 Outbox</span><strong>{ops?.outboxNew ?? "—"}</strong></div>
        <div className="admin-stat"><span>死信 Outbox</span><strong>{ops?.outboxDead ?? "—"}</strong></div>
        <div className="admin-stat"><span>MQ 已消费事件</span><strong>{ops?.consumedEvents ?? "—"}</strong></div>
        <div className="admin-stat"><span>最近对账</span><strong>{ops?.latestReconStatus ?? "—"}</strong></div>
      </div>
      <Section
        title="日志归档"
        description="Outbox、消费记录、审计和对账报告先压缩归档再清理；业务与财务数据只导出不删除。"
        actions={
          <>
            <button className="primary-button" onClick={() => archiveRun.mutate()} disabled={archiveRun.isPending}>
              立即归档到期数据
            </button>
          </>
        }
      >
        <div className="admin-inline-form">
          <label>
            导出 N 天前已结束订单
            <input
              type="number"
              min={1}
              value={beforeDays}
              onChange={(event) => setBeforeDays(Number(event.target.value) || 180)}
            />
          </label>
          <button className="ghost-button" onClick={() => exportBusiness.mutate()} disabled={exportBusiness.isPending}>
            导出业务归档
          </button>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr><th>类型</th><th>文件</th><th>行数</th><th>大小</th><th>时间</th></tr>
            </thead>
            <tbody>
              {(manifests.data ?? []).slice(0, 20).map((manifest: ArchiveManifest) => (
                <tr key={manifest.id}>
                  <td>{manifest.archiveType}</td>
                  <td className="admin-mono">{manifest.filePath}</td>
                  <td>{manifest.rowCount}</td>
                  <td>{manifest.sizeBytes} B</td>
                  <td>{formatTime(manifest.createdAt)}</td>
                </tr>
              ))}
              {(manifests.data ?? []).length === 0 ? (
                <tr><td colSpan={5}>暂无归档记录</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Section>
      <Section
        title="Kafka 死信队列"
        description="查看当前 DLT 消息，必要时重放回主 topic。"
        actions={
          <button className="ghost-button" onClick={() => replay.mutate()} disabled={replay.isPending}>
            {replay.isPending ? "重放中..." : "重放全部 DLT"}
          </button>
        }
      >
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Topic</th><th>Partition</th><th>Offset</th><th>Key</th><th>负载</th></tr></thead>
            <tbody>
              {(dlt.data ?? []).map((message: DltMessage, index: number) => (
                <tr key={`${message.topic}-${message.offset}-${index}`}>
                  <td>{message.topic}</td>
                  <td>{message.partition}</td>
                  <td>{message.offset}</td>
                  <td className="admin-mono">{message.key ?? "—"}</td>
                  <td className="admin-mono admin-cell-clip">{message.value ?? ""}</td>
                </tr>
              ))}
              {(dlt.data ?? []).length === 0 ? (
                <tr><td colSpan={5}>{dlt.isLoading ? "加载中..." : "当前没有死信消息"}</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}

function UsersTab({ readOnly }: { readOnly: boolean }) {
  const queryClient = useQueryClient();
  const [username, setUsername] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(0);
  const [message, setMessage] = useState("");
  const users = useQuery({
    queryKey: ["admin", "users", username, roleFilter, statusFilter, page],
    queryFn: () =>
      fetchUsers({
        username: username || undefined,
        role: roleFilter || undefined,
        status: statusFilter || undefined,
        page,
        size: 15,
      }),
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
  const update = useMutation({
    mutationFn: (args: { id: number; body: { role?: string; status?: string } }) =>
      updateUser(args.id, args.body),
    onSuccess: (user) => {
      setMessage(`已更新 ${user.username}`);
      refresh();
    },
    onError: (err) => setMessage(errorMessage(err)),
  });
  const resetPassword = useMutation({
    mutationFn: (args: { id: number; password: string }) =>
      resetUserPassword(args.id, args.password),
    onSuccess: () => {
      setMessage("已重置密码，对方需要重新登录并修改密码");
      refresh();
    },
    onError: (err) => setMessage(errorMessage(err)),
  });
  const askReset = (user: AdminUser) => {
    const password = window.prompt(`输入 ${user.username} 的临时新密码（至少10位，含字母数字）`);
    if (password) resetPassword.mutate({ id: user.id, password });
  };
  return (
    <div className="admin-tab-content">
      {message ? <Notice kind="ok">{message}</Notice> : null}
      {users.error ? <Notice kind="error">{errorMessage(users.error)}</Notice> : null}
      <Section title="用户与角色" description="支持 USER、SUPPORT 只读客服、ADMIN 管理员；禁用、改角色、重置密码会立即使旧登录失效。">
        <div className="admin-inline-form">
          <input placeholder="按用户名搜索" value={username} onChange={(e) => { setUsername(e.target.value); setPage(0); }} />
          <select value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value); setPage(0); }}>
            <option value="">全部角色</option>
            <option value="USER">USER</option>
            <option value="SUPPORT">SUPPORT</option>
            <option value="ADMIN">ADMIN</option>
          </select>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(0); }}>
            <option value="">全部状态</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="DISABLED">DISABLED</option>
          </select>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr><th>ID</th><th>用户名</th><th>显示名</th><th>角色</th><th>状态</th><th>最后登录</th><th>操作</th></tr>
            </thead>
            <tbody>
              {(users.data?.items ?? []).map((user) => (
                <tr key={user.id}>
                  <td>{user.id}</td>
                  <td>{user.username}</td>
                  <td>{user.displayName}</td>
                  <td>
                    <select
                      value={user.role}
                      disabled={readOnly}
                      onChange={(e) => update.mutate({ id: user.id, body: { role: e.target.value } })}
                    >
                      <option value="USER">USER</option>
                      <option value="SUPPORT">SUPPORT</option>
                      <option value="ADMIN">ADMIN</option>
                    </select>
                  </td>
                  <td>
                    {readOnly ? (
                      <span>{user.status}</span>
                    ) : (
                      <button
                        className="ghost-button"
                        onClick={() =>
                          update.mutate({
                            id: user.id,
                            body: { status: user.status === "ACTIVE" ? "DISABLED" : "ACTIVE" },
                          })
                        }
                      >
                        {user.status === "ACTIVE" ? "禁用" : "启用"}
                      </button>
                    )}
                  </td>
                  <td>{formatTime(user.lastLoginAt)}</td>
                  <td>
                    {readOnly ? "只读" : (
                      <button className="ghost-button" onClick={() => askReset(user)}>重置密码</button>
                    )}
                  </td>
                </tr>
              ))}
              {(users.data?.items ?? []).length === 0 ? <tr><td colSpan={7}>暂无用户</td></tr> : null}
            </tbody>
          </table>
        </div>
        <Pager page={users.data?.page ?? 0} totalPages={users.data?.totalPages ?? 0} onChange={setPage} />
      </Section>
    </div>
  );
}

function ProductsTab({ readOnly }: { readOnly: boolean }) {
  const queryClient = useQueryClient();
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [tokenAmount, setTokenAmount] = useState(1000);
  const [priceCents, setPriceCents] = useState(1000);
  const [message, setMessage] = useState("");
  const products = useQuery({ queryKey: ["admin", "products"], queryFn: fetchProducts });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin", "products"] });
  const create = useMutation({
    mutationFn: () => createProduct({ sku: sku.trim(), name: name.trim(), tokenAmount, priceCents }),
    onSuccess: (product) => {
      setMessage(`已创建商品 ${product.name}`);
      setSku("");
      setName("");
      refresh();
    },
    onError: (err) => setMessage(errorMessage(err)),
  });
  const toggle = useMutation({
    mutationFn: (product: Product) =>
      updateProduct(product.id, { status: product.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" }),
    onSuccess: refresh,
    onError: (err) => setMessage(errorMessage(err)),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate();
  };
  return (
    <div className="admin-tab-content">
      {message ? <Notice kind="ok">{message}</Notice> : null}
      {products.error ? <Notice kind="error">{errorMessage(products.error)}</Notice> : null}
      {!readOnly ? (
        <Section title="新建商品">
          <form className="admin-grid-form" onSubmit={submit}>
            <label>SKU<input value={sku} onChange={(e) => setSku(e.target.value)} required /></label>
            <label>名称<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
            <label>Token 数<input type="number" min={1} value={tokenAmount} onChange={(e) => setTokenAmount(Number(e.target.value))} /></label>
            <label>价格（分）<input type="number" min={1} value={priceCents} onChange={(e) => setPriceCents(Number(e.target.value))} /></label>
            <button className="primary-button" type="submit" disabled={create.isPending}>创建商品</button>
          </form>
        </Section>
      ) : null}
      <Section title="商品列表">
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>ID</th><th>SKU</th><th>名称</th><th>Token</th><th>价格</th><th>状态</th><th>更新时间</th><th>操作</th></tr></thead>
            <tbody>
              {(products.data ?? []).map((product) => (
                <tr key={product.id}>
                  <td>{product.id}</td><td className="admin-mono">{product.sku}</td><td>{product.name}</td>
                  <td>{product.tokenAmount}</td><td>{formatMoney(product.priceCents)}</td>
                  <td>{product.status}</td><td>{formatTime(product.updatedAt)}</td>
                  <td>{readOnly ? "只读" : (
                    <button className="ghost-button" onClick={() => toggle.mutate(product)}>
                      {product.status === "ACTIVE" ? "下架" : "上架"}
                    </button>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}

function FlashSalesTab({ readOnly }: { readOnly: boolean }) {
  const queryClient = useQueryClient();
  const products = useQuery({ queryKey: ["admin", "products"], queryFn: fetchProducts });
  const activities = useQuery({ queryKey: ["admin", "flashsales"], queryFn: fetchActivities });
  const [message, setMessage] = useState("");
  const [form, setForm] = useState(() => {
    const start = new Date(Date.now() + 60_000);
    const end = new Date(Date.now() + 3_600_000);
    return {
      productId: 1,
      name: "",
      discountBp: 8000,
      quota: 10,
      perUserLimit: 1,
      paymentTimeoutMinutes: 5,
      startsAt: toUtcLocalString(start),
      endsAt: toUtcLocalString(end),
    };
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin", "flashsales"] });
  const create = useMutation({ mutationFn: () => createActivity(form), onSuccess: () => { setMessage("活动已创建"); setForm((f) => ({ ...f, name: "" })); refresh(); }, onError: (err) => setMessage(errorMessage(err)) });
  const end = useMutation({ mutationFn: endActivity, onSuccess: () => { setMessage("活动已结束"); refresh(); }, onError: (err) => setMessage(errorMessage(err)) });
  const reconcile = useMutation({ mutationFn: reconcileActivity, onSuccess: (r) => { setMessage(r.repaired ? `已修复库存：${r.redisBefore ?? "空"} → ${r.dbRemaining}` : `库存一致：${r.dbRemaining}`); refresh(); }, onError: (err) => setMessage(errorMessage(err)) });
  const rebuild = useMutation({ mutationFn: rebuildActivityCache, onSuccess: () => { setMessage("已重建缓存"); refresh(); }, onError: (err) => setMessage(errorMessage(err)) });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate();
  };
  const rename = (activity: FlashSaleActivity) => {
    const name = window.prompt("新的活动名称", activity.name);
    if (name) updateActivity(activity.id, { name }).then(refresh, (err) => setMessage(errorMessage(err)));
  };
  return (
    <div className="admin-tab-content">
      {message ? <Notice kind="ok">{message}</Notice> : null}
      {activities.error ? <Notice kind="error">{errorMessage(activities.error)}</Notice> : null}
      {!readOnly ? (
        <Section title="创建秒杀活动">
          <form className="admin-grid-form" onSubmit={submit}>
          <label>商品
            <select value={form.productId} onChange={(e) => setForm({ ...form, productId: Number(e.target.value) })}>
              {(products.data ?? []).filter((p) => p.status === "ACTIVE").map((p) => (
                <option key={p.id} value={p.id}>{p.id} · {p.name}</option>
              ))}
            </select>
          </label>
          <label>活动名<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
          <label>折扣（万元）<input type="number" min={0} max={10000} value={form.discountBp} onChange={(e) => setForm({ ...form, discountBp: Number(e.target.value) })} /></label>
          <label>名额<input type="number" min={1} value={form.quota} onChange={(e) => setForm({ ...form, quota: Number(e.target.value) })} /></label>
          <label>每人限购<input type="number" min={1} value={form.perUserLimit} onChange={(e) => setForm({ ...form, perUserLimit: Number(e.target.value) })} /></label>
          <label>支付超时(分)<input type="number" min={1} max={1440} value={form.paymentTimeoutMinutes} onChange={(e) => setForm({ ...form, paymentTimeoutMinutes: Number(e.target.value) })} /></label>
          <label>开始时间<input type="datetime-local" value={toInputLocal(form.startsAt)} onChange={(e) => setForm({ ...form, startsAt: fromInputLocal(e.target.value) })} required /></label>
          <label>结束时间<input type="datetime-local" value={toInputLocal(form.endsAt)} onChange={(e) => setForm({ ...form, endsAt: fromInputLocal(e.target.value) })} required /></label>
            <button className="primary-button" type="submit" disabled={create.isPending}>创建活动</button>
          </form>
          <p className="admin-muted">折扣 10000 表示原价，8000 表示 8 折；时间按浏览器时区输入并转换为服务端时间。</p>
        </Section>
      ) : null}
      <Section title="活动列表">
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>ID</th><th>名称</th><th>商品</th><th>状态</th><th>已售/名额</th><th>实时剩余</th><th>窗口</th><th>支付超时</th><th>操作</th></tr></thead>
            <tbody>
              {(activities.data ?? []).map((activity) => (
                <tr key={activity.id}>
                  <td>{activity.id}</td><td>{activity.name}</td><td>{activity.productId}</td>
                  <td>{activity.status} / {activity.effectiveStatus}</td>
                  <td>{activity.sold} / {activity.quota}</td>
                  <td>{activity.remaining}</td>
                  <td>{formatTime(activity.startsAt)} ~ {formatTime(activity.endsAt)}</td>
                  <td>{activity.paymentTimeoutMinutes} 分钟</td>
                  <td className="admin-row-actions">
                    {readOnly ? "只读" : (
                      <>
                        <button className="ghost-button" onClick={() => rename(activity)}>改名</button>
                        <button className="ghost-button" onClick={() => reconcile.mutate(activity.id)}>对账</button>
                        <button className="ghost-button" onClick={() => rebuild.mutate(activity.id)}>重建缓存</button>
                        <button className="ghost-button" disabled={activity.status === "ENDED"} onClick={() => end.mutate(activity.id)}>提前结束</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}

function PricingTab({ readOnly }: { readOnly: boolean }) {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState("");
  const [form, setForm] = useState({
    provider: "",
    model: "",
    inputCreditsPerK: 1,
    outputCreditsPerK: 2,
    reasoningCreditsPerK: 2,
    cachedCreditsPerK: 0,
    effectiveFrom: toUtcLocalString(new Date()),
  });
  const rules = useQuery({ queryKey: ["admin", "pricing"], queryFn: fetchPricingRules });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin", "pricing"] });
  const create = useMutation({
    mutationFn: () => createPricingRule(form),
    onSuccess: () => { setMessage("定价规则已创建"); refresh(); },
    onError: (err) => setMessage(errorMessage(err)),
  });
  const deactivate = useMutation({
    mutationFn: deactivatePricingRule,
    onSuccess: () => { setMessage("定价规则已停用"); refresh(); },
    onError: (err) => setMessage(errorMessage(err)),
  });
  const submit = (event: FormEvent) => { event.preventDefault(); create.mutate(); };
  return (
    <div className="admin-tab-content">
      {message ? <Notice kind="ok">{message}</Notice> : null}
      {!readOnly ? (
        <Section title="新增定价版本" description="按 provider/model 维护新版本；生效时间到达后自动用于结算。">
          <form className="admin-grid-form" onSubmit={submit}>
          <label>Provider<input value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} required /></label>
          <label>Model<input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} required /></label>
          <label>输入/1K<input type="number" min={0} value={form.inputCreditsPerK} onChange={(e) => setForm({ ...form, inputCreditsPerK: Number(e.target.value) })} /></label>
          <label>输出/1K<input type="number" min={0} value={form.outputCreditsPerK} onChange={(e) => setForm({ ...form, outputCreditsPerK: Number(e.target.value) })} /></label>
          <label>推理/1K<input type="number" min={0} value={form.reasoningCreditsPerK} onChange={(e) => setForm({ ...form, reasoningCreditsPerK: Number(e.target.value) })} /></label>
          <label>缓存/1K<input type="number" min={0} value={form.cachedCreditsPerK} onChange={(e) => setForm({ ...form, cachedCreditsPerK: Number(e.target.value) })} /></label>
          <label>生效时间<input type="datetime-local" value={toInputLocal(form.effectiveFrom)} onChange={(e) => setForm({ ...form, effectiveFrom: fromInputLocal(e.target.value) })} required /></label>
            <button className="primary-button" type="submit" disabled={create.isPending}>创建版本</button>
          </form>
        </Section>
      ) : null}
      <Section title="定价规则">
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>ID</th><th>Provider</th><th>Model</th><th>输入/输出/推理/缓存</th><th>生效时间</th><th>状态</th><th>操作</th></tr></thead>
            <tbody>
              {(rules.data ?? []).map((rule: PricingRule) => (
                <tr key={rule.id}>
                  <td>{rule.id}</td><td>{rule.provider}</td><td>{rule.model}</td>
                  <td>{rule.inputCreditsPerK} / {rule.outputCreditsPerK} / {rule.reasoningCreditsPerK} / {rule.cachedCreditsPerK}</td>
                  <td>{formatTime(rule.effectiveFrom)}</td>
                  <td>{rule.active ? "启用" : "停用"}</td>
                  <td>{readOnly ? "只读" : (
                    <button className="ghost-button" disabled={!rule.active} onClick={() => deactivate.mutate(rule.id)}>停用</button>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}

function OrdersTab() {
  const [orderNo, setOrderNo] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const orders = useQuery({
    queryKey: ["admin", "orders", orderNo, status, page],
    queryFn: () => fetchOrders({ orderNo: orderNo || undefined, status: status || undefined, page, size: 20 }),
  });
  return (
    <div className="admin-tab-content">
      {orders.error ? <Notice kind="error">{errorMessage(orders.error)}</Notice> : null}
      <Section title="订单查询">
        <div className="admin-inline-form">
          <input placeholder="订单号" value={orderNo} onChange={(e) => { setOrderNo(e.target.value); setPage(0); }} />
          <input placeholder="状态，如 PAID" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} />
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>ID</th><th>订单号</th><th>用户</th><th>数量</th><th>金额</th><th>状态</th><th>创建时间</th><th>支付时间</th></tr></thead>
            <tbody>
              {(orders.data?.items ?? []).map((order: OrderSummary) => (
                <tr key={order.id}>
                  <td>{order.id}</td><td className="admin-mono">{order.orderNo}</td><td>{order.userId}</td>
                  <td>{order.quantity}</td><td>{formatMoney(order.amountCents)}</td><td>{order.status}</td>
                  <td>{formatTime(order.createdAt)}</td><td>{formatTime(order.paidAt)}</td>
                </tr>
              ))}
              {(orders.data?.items ?? []).length === 0 ? <tr><td colSpan={8}>暂无订单</td></tr> : null}
            </tbody>
          </table>
        </div>
        <Pager page={orders.data?.page ?? 0} totalPages={orders.data?.totalPages ?? 0} onChange={setPage} />
      </Section>
    </div>
  );
}

function PaymentsTab() {
  const [paymentNo, setPaymentNo] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const payments = useQuery({
    queryKey: ["admin", "payments", paymentNo, status, page],
    queryFn: () => fetchPayments({ paymentNo: paymentNo || undefined, status: status || undefined, page, size: 20 }),
  });
  return (
    <div className="admin-tab-content">
      {payments.error ? <Notice kind="error">{errorMessage(payments.error)}</Notice> : null}
      <Section title="支付单查询">
        <div className="admin-inline-form">
          <input placeholder="支付单号" value={paymentNo} onChange={(e) => { setPaymentNo(e.target.value); setPage(0); }} />
          <input placeholder="状态，如 SUCCEEDED" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} />
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>ID</th><th>支付单号</th><th>订单</th><th>用户</th><th>金额</th><th>已退</th><th>状态</th><th>渠道流水</th></tr></thead>
            <tbody>
              {(payments.data?.items ?? []).map((payment: Payment) => (
                <tr key={payment.id}>
                  <td>{payment.id}</td><td className="admin-mono">{payment.paymentNo}</td>
                  <td>{payment.orderId}</td><td>{payment.userId}</td>
                  <td>{formatMoney(payment.amountCents)}</td><td>{formatMoney(payment.refundedCents)}</td>
                  <td>{payment.status}</td><td className="admin-mono">{payment.externalTxnId ?? "—"}</td>
                </tr>
              ))}
              {(payments.data?.items ?? []).length === 0 ? <tr><td colSpan={8}>暂无支付单</td></tr> : null}
            </tbody>
          </table>
        </div>
        <Pager page={payments.data?.page ?? 0} totalPages={payments.data?.totalPages ?? 0} onChange={setPage} />
      </Section>
    </div>
  );
}

function RefundsTab() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const refunds = useQuery({
    queryKey: ["admin", "refunds", status, page],
    queryFn: () => fetchRefunds({ status: status || undefined, page, size: 20 }),
  });
  return (
    <div className="admin-tab-content">
      {refunds.error ? <Notice kind="error">{errorMessage(refunds.error)}</Notice> : null}
      <Section title="退款查询">
        <div className="admin-inline-form">
          <input placeholder="状态，如 SUCCEEDED" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} />
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>ID</th><th>退款单号</th><th>订单</th><th>金额</th><th>状态</th><th>成功时间</th></tr></thead>
            <tbody>
              {(refunds.data?.items ?? []).map((refund: Refund) => (
                <tr key={refund.id}>
                  <td>{refund.id}</td><td className="admin-mono">{refund.refundNo}</td>
                  <td>{refund.orderId}</td><td>{formatMoney(refund.amountCents)}</td>
                  <td>{refund.status}</td><td>{formatTime(refund.succeededAt)}</td>
                </tr>
              ))}
              {(refunds.data?.items ?? []).length === 0 ? <tr><td colSpan={6}>暂无退款</td></tr> : null}
            </tbody>
          </table>
        </div>
        <Pager page={refunds.data?.page ?? 0} totalPages={refunds.data?.totalPages ?? 0} onChange={setPage} />
      </Section>
    </div>
  );
}

function UsageTab() {
  const [userId, setUserId] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const usage = useQuery({
    queryKey: ["admin", "usage", userId, status, page],
    queryFn: () => fetchUsage({ userId: userId ? Number(userId) : undefined, status: status || undefined, page, size: 20 }),
  });
  return (
    <div className="admin-tab-content">
      {usage.error ? <Notice kind="error">{errorMessage(usage.error)}</Notice> : null}
      <Section title="额度与用量">
        <div className="admin-inline-form">
          <input placeholder="用户 ID" value={userId} onChange={(e) => { setUserId(e.target.value); setPage(0); }} />
          <input placeholder="状态，如 SETTLED" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} />
        </div>
        <div className="admin-stats">
          <div className="admin-stat"><span>记录数</span><strong>{usage.data?.summary.totalReservations ?? "—"}</strong></div>
          <div className="admin-stat"><span>预留额度</span><strong>{usage.data?.summary.totalReservedCredits ?? "—"}</strong></div>
          <div className="admin-stat"><span>实际消耗</span><strong>{usage.data?.summary.totalActualCredits ?? "—"}</strong></div>
          <div className="admin-stat"><span>未计费额度</span><strong>{usage.data?.summary.totalUnbilledCredits ?? "—"}</strong></div>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>预留单号</th><th>用户</th><th>会话</th><th>任务</th><th>预留</th><th>实际</th><th>未计费</th><th>状态</th><th>时间</th></tr></thead>
            <tbody>
              {(usage.data?.items ?? []).map((item: UsageRecord) => (
                <tr key={item.reservationNo}>
                  <td className="admin-mono">{item.reservationNo}</td><td>{item.userId}</td>
                  <td className="admin-mono">{item.sessionId}</td><td>{item.jobType}</td>
                  <td>{item.reservedCredits}</td><td>{item.actualCredits}</td><td>{item.unbilledCredits}</td>
                  <td>{item.status}</td><td>{formatTime(item.createdAt)}</td>
                </tr>
              ))}
              {(usage.data?.items ?? []).length === 0 ? <tr><td colSpan={9}>暂无用量记录</td></tr> : null}
            </tbody>
          </table>
        </div>
        <Pager page={usage.data?.page ?? 0} totalPages={usage.data?.totalPages ?? 0} onChange={setPage} />
      </Section>
    </div>
  );
}

function AuditTab() {
  const [action, setAction] = useState("");
  const [targetType, setTargetType] = useState("");
  const [page, setPage] = useState(0);
  const audit = useQuery({
    queryKey: ["admin", "audit", action, targetType, page],
    queryFn: () => fetchAudit({ action: action || undefined, targetType: targetType || undefined, page, size: 20 }),
  });
  return (
    <div className="admin-tab-content">
      {audit.error ? <Notice kind="error">{errorMessage(audit.error)}</Notice> : null}
      <Section title="审计日志">
        <div className="admin-inline-form">
          <input placeholder="动作，如 ORDER_PAY" value={action} onChange={(e) => { setAction(e.target.value); setPage(0); }} />
          <input placeholder="目标类型，如 order" value={targetType} onChange={(e) => { setTargetType(e.target.value); setPage(0); }} />
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>ID</th><th>主体</th><th>动作</th><th>目标</th><th>详情</th><th>Request ID</th><th>时间</th></tr></thead>
            <tbody>
              {(audit.data?.items ?? []).map((item: AuditRecord) => (
                <tr key={item.id}>
                  <td>{item.id}</td><td>{item.actorType} #{item.actorId}</td><td>{item.action}</td>
                  <td>{item.targetType} #{item.targetId}</td>
                  <td className="admin-mono admin-cell-clip">{item.detailJson ?? ""}</td>
                  <td className="admin-mono">{item.requestId ?? "—"}</td>
                  <td>{formatTime(item.createdAt)}</td>
                </tr>
              ))}
              {(audit.data?.items ?? []).length === 0 ? <tr><td colSpan={7}>暂无审计记录</td></tr> : null}
            </tbody>
          </table>
        </div>
        <Pager page={audit.data?.page ?? 0} totalPages={audit.data?.totalPages ?? 0} onChange={setPage} />
      </Section>
    </div>
  );
}

function toInputLocal(utcNaive: string): string {
  const date = new Date(`${utcNaive}Z`);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function fromInputLocal(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return toUtcLocalString(date);
}

export function AdminPage() {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AdminUser | null>(() => (getAdminToken() ? getAdminUser() : null));
  const [tab, setTab] = useState<TabKey>(() => {
    const initialUser = getAdminToken() ? getAdminUser() : null;
    return initialUser?.role === "ADMIN" ? "overview" : "orders";
  });
  const isAdmin = user?.role === "ADMIN";

  useEffect(() => {
    const onCleared = () => {
      queryClient.clear();
      setUser(null);
    };
    window.addEventListener("bf-admin-session-cleared", onCleared);
    return () => window.removeEventListener("bf-admin-session-cleared", onCleared);
  }, [queryClient]);

  if (!user) {
    return (
      <LoginView
        onSuccess={(nextUser) => {
          setTab(nextUser.role === "ADMIN" ? "overview" : "orders");
          setUser(nextUser);
        }}
      />
    );
  }
  if (user.mustChangePassword) {
    return <ForcePasswordChange user={user} />;
  }
  const logout = async () => {
    await adminLogout();
    queryClient.clear();
    setUser(null);
  };
  const visibleTabs = TABS.filter((item) => isAdmin || item.key !== "overview");
  const renderTab = () => {
    switch (tab) {
      case "overview": return isAdmin ? <OverviewTab /> : <OrdersTab />;
      case "users": return <UsersTab readOnly={!isAdmin} />;
      case "products": return <ProductsTab readOnly={!isAdmin} />;
      case "flashsales": return <FlashSalesTab readOnly={!isAdmin} />;
      case "pricing": return <PricingTab readOnly={!isAdmin} />;
      case "orders": return <OrdersTab />;
      case "payments": return <PaymentsTab />;
      case "refunds": return <RefundsTab />;
      case "usage": return <UsageTab />;
      case "audit": return <AuditTab />;
    }
  };
  return (
    <main className="admin-page">
      <header className="admin-topbar">
        <div>
          <p className="library-kicker">Bookfriend Platform</p>
          <h1>平台管理后台</h1>
        </div>
        <div className="admin-user-box">
          <span>{user.displayName || user.username} · {user.role}</span>
          <a className="ghost-button" href="/">返回阅读端</a>
          <button className="ghost-button" onClick={() => void logout()}>退出登录</button>
        </div>
      </header>
      <nav className="admin-tabs">
        {visibleTabs.map((item) => (
          <button
            key={item.key}
            className={tab === item.key ? "admin-tab admin-tab-active" : "admin-tab"}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </nav>
      <div className="admin-body">{renderTab()}</div>
    </main>
  );
}
