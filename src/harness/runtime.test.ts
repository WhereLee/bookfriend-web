import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionRuntime } from "./runtime";
import { assistantEntry, makeItem, makeSnapshot, userEntry } from "./testing";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SessionRuntime submissions", () => {
  it("shows an immediate echo and retires it on the durable message", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ accepted: true }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const runtime = new SessionRuntime("s1", { url: "ws://test/api/remote.mux" });
    runtime.store.proposeBaseline(
      makeSnapshot({
        seq: 4,
        messages: [userEntry(1, "hello", "u1"), assistantEntry(2, "hi")],
      }),
    );
    runtime.store.acceptBaseline();

    await runtime.submit("draft");
    const pending = runtime.store.getState().pending;
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      text: "draft",
      state: "accepted",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const clientMessageId = pending[0].clientMessageId;

    runtime.store.applyItem(
      makeItem(5, [
        {
          key: "transcript",
          value: {
            messages: [
              userEntry(1, "hello", "u1"),
              assistantEntry(2, "hi"),
              userEntry(5, "draft", clientMessageId),
            ],
          },
          stateVersion: 2,
          viewSchema: "transcript.v2",
        },
      ]),
    );
    expect(runtime.store.getState().pending).toEqual([]);
  });

  it("keeps a failed submission visible until it is dismissed", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      statusText: "Conflict",
      json: async () => ({ detail: "turn already running" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const runtime = new SessionRuntime("s1", { url: "ws://test/api/remote.mux" });
    await runtime.submit("nope");
    const pending = runtime.store.getState().pending;
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      text: "nope",
      state: "failed",
      error: "turn already running",
    });
    runtime.dismissFailed();
    expect(runtime.store.getState().pending).toEqual([]);
  });

  it("keeps the quota rejection detail from a 402 response", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 402,
      statusText: "Payment Required",
      json: async () => ({ detail: "额度不足，无法开始本轮对话" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const runtime = new SessionRuntime("s1", { url: "ws://test/api/remote.mux" });
    await runtime.submit("draft");
    const pending = runtime.store.getState().pending;
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      text: "draft",
      state: "failed",
      error: "额度不足，无法开始本轮对话",
    });
  });

  it("keeps the fail-closed quota detail from a 503 response", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      statusText: "Service Unavailable",
      json: async () => ({ detail: "配额服务暂不可用" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const runtime = new SessionRuntime("s1", { url: "ws://test/api/remote.mux" });
    await runtime.submit("draft");
    const pending = runtime.store.getState().pending;
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      text: "draft",
      state: "failed",
      error: "配额服务暂不可用",
    });
  });

  it("returns a cancel failure without freezing the live stream", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      statusText: "Bad",
      json: async () => ({ detail: "stop failed" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const runtime = new SessionRuntime("s1", { url: "ws://test/api/remote.mux" });
    const message = await runtime.cancelTurn();
    expect(message).toBe("stop failed");
    expect(runtime.store.getState().status).toBe("connecting");
    expect(runtime.store.getState().lastError).toBeNull();
  });
});
