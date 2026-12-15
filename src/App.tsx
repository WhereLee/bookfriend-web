import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";

const LibraryPage = lazy(() =>
  import("./features/library/LibraryPage").then((module) => ({
    default: module.LibraryPage,
  })),
);
const HarnessBookPage = lazy(() =>
  import("./features/harness/HarnessBookPage").then((module) => ({
    default: module.HarnessBookPage,
  })),
);
const HarnessChatPage = lazy(() =>
  import("./features/harness/HarnessChatPage").then((module) => ({
    default: module.HarnessChatPage,
  })),
);
const AdminPage = lazy(() =>
  import("./features/admin/AdminPage").then((module) => ({
    default: module.AdminPage,
  })),
);

function LoadingPage() {
  return (
    <main className="page">
      <p className="library-kicker">书房</p>
      <h1 className="library-title">正在打开…</h1>
    </main>
  );
}

function NotFound() {
  return (
    <main className="page">
      <p className="library-kicker">404</p>
      <h1 className="library-title">这一页不在书房里。</h1>
      <p className="library-lede">回到书架，重新选一本书。</p>
      <a className="primary-button" href="/" style={{ marginTop: 24 }}>
        回书房
      </a>
    </main>
  );
}

export function App() {
  return (
    <Suspense fallback={<LoadingPage />}>
      <Routes>
        <Route path="/" element={<LibraryPage />} />
        <Route path="/books/:bookId" element={<HarnessBookPage />} />
        <Route
          path="/books/:bookId/sessions/:sessionId"
          element={<HarnessBookPage />}
        />
        <Route path="/harness/:sessionId" element={<HarnessChatPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/*" element={<AdminPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
