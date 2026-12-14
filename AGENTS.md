# Bookfriend Web 指南

本仓库是 Bookfriend 的独立前端工程：React 19 + TypeScript 5.7 + Vite 6 + React Router 7 + TanStack Query + Radix。后端 Python AI 服务和 Java 平台是独立仓库；本仓库不包含后端源码，也不依赖后端源代码目录即可完成前端开发、单测和构建。

## 目录与职责

- `src/App.tsx`：路由
  - `/`：`LibraryPage`（书架、上传、删除/替换入口）
  - `/books/:bookId`、`/books/:bookId/sessions/:sessionId`：`HarnessBookPage`
  - `/harness/:sessionId`：`HarnessChatPage`
- `src/api.ts`：REST 请求（超时/Abort/401 与统一错误处理）；`types.ts` 是 REST 数据模型
- `src/features/library/`：书架与上传（`LibraryPage`、`dropFiles.ts`）
- `src/features/harness/`：图书/会话页、`JobsPanel`、`SubagentPanel`
- `src/features/chat/`：`Composer`（输入法/发送键）、`MessageRow`、`ReasoningNote`、`RichText`、`TurnProgress`、`messageState.ts`、`progress.ts`、`citations.ts`
- `src/features/citations/`：引用抽屉与来源解析
- `src/features/models/`：模型列表/切换（`ModelPicker`、`modelsApi.ts`）
- `src/features/sessions/`：会话侧栏与日期分组
- `src/harness/`：会话协议与前端运行时核心，不要绕过它直接操作 WebSocket
  - `contract.ts`：帧类型、错误码、projection key 校验
  - `transport.ts`：`MuxTransport`（`/api/remote.mux` 连接、重连、repair page、generation/seq 校验）
  - `store.ts`：`ProjectionStore`（服务端 projection 的唯一 UI 状态源）
  - `runtime.ts`：`SessionRuntime`（`POST .../messages`、`POST .../cancel`，`clientMessageId` pending 管理）
  - `useSessionRuntime.ts`：React 集成
  - `jobsApi.ts`、`subagentApi.ts`、`sessionsApi.ts`、`views.ts`
- `src/styles/`：tokens/layout/library/harness/citations/base CSS；视觉遵循纸色/墨色/朱砂 token
- `e2e/`：Playwright 冒烟（读者流、移动端、模型切换、流状态、视觉快照）
- `tests/fixtures/V1-06-contract.json`：本仓库持有的 HTTP/WS/投影契约 fixture

## 后端边界与契约

- 默认请求同源 `/api/...` 和 `/api/remote.mux`；本地开发用 Vite 代理，默认目标 `http://127.0.0.1:8000`，可用 `VITE_API_PROXY_TARGET` 覆盖（例如指向 Java gateway 或本地 Python 服务）。
- 前端不依赖任何后端源码；契约以 `src/harness/contract.ts`、API 接口和 `tests/fixtures/V1-06-contract.json` 为准。后端契约变更通过独立集成流程同步，不在本仓库引入跨仓库源码引用。
- 状态以 `ProjectionStore` + `MuxTransport` 为准；提交消息必须带 `clientMessageId`，pending echo 与 durable 消息的合并规则以 `store.ts`/`runtime.ts`/测试为准。
- UI 文案为中文；保留现有可访问性标签、键盘/输入法行为和 reduced-motion 兼容。
- 不新增外部状态库或 UI 框架；不引入新的全局样式覆盖。代码注释已清理，不要添加解释性注释。

## 命令

在仓库根目录运行：

```bash
npm ci
npm run lint
npm test
npm run build
npx tsc --noEmit
```

- `npm run build` 已包含 `tsc --noEmit && vite build`。
- 本地开发：`npm run dev`（端口 5174；代理 `/api` 到 `VITE_API_PROXY_TARGET` 或 `http://127.0.0.1:8000`）。
- 契约测试：`npx vitest run src/harness/contract.test.ts`。
- E2E：`npm run test:e2e`；需要外部已启动的后端服务（默认 `http://127.0.0.1:8000`，可通过 `PLAYWRIGHT_BASE_URL` 指定）以及本地书库/会话种子数据，不依赖后端源码；默认使用本机 Chrome（可用 `PLAYWRIGHT_CHANNEL` 覆盖），视觉快照与平台相关。E2E 不在默认 CI 中运行。
