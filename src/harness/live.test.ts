import { describe, expect, it } from "vitest";
import { ProtocolViolation, decodeServerFrame } from "./contract";
import { ProjectionStore } from "./store";
import { MuxTransport } from "./transport";
import { activeTurn, assistantDraft } from "./views";
import { FakeScheduler, FakeSocket, makeItem, makeSnapshot } from "./testing";

const liveFrame = {
  type: "live",
  streamId: "st1",
  generation: 1,
  sessionId: "s1",
  turn: 1,
  step: 2,
  kind: "text",
  delta: "流",
};

function decodedLive(extra: Record<string, unknown> = {}) {
  const frame = decodeServerFrame({ ...liveFrame, ...extra });
  if (frame.type !== "live") throw new Error("expected a live frame");
  return frame;
}

function runningStore(): ProjectionStore {
  const store = new ProjectionStore("s1");
  store.proposeBaseline(makeSnapshot({ seq: 4, activeText: "" }));
  store.acceptBaseline();
  return store;
}

describe("live stream contract", () => {
  it("decodes validated live frames and rejects invalid deltas", () => {
    expect(decodeServerFrame(liveFrame)).toEqual(liveFrame);
    expect(() =>
      decodeServerFrame({ ...liveFrame, kind: "tool" }),
    ).toThrow(ProtocolViolation);
    expect(() => decodeServerFrame({ ...liveFrame, delta: "" })).toThrow(
      ProtocolViolation,
    );
  });

  it("merges live deltas into activeTurn until durable text arrives", () => {
    const store = runningStore();
    store.applyLive(decodedLive());
    expect(activeTurn(store.getState())?.text).toBe("流");
    expect(assistantDraft(store.getState())?.text).toBe("流");
    store.applyLive(decodedLive({ delta: "式" }));
    expect(activeTurn(store.getState())?.text).toBe("流式");

    store.applyItem(
      makeItem(5, [
        {
          key: "activeTurn",
          value: {
            turn: 1,
            turn_id: "t1",
            status: "running",
            started_at: 0,
            last_event_seq: 5,
            step: 2,
            text: "流式答案",
            reasoning: "",
          },
        },
      ]),
    );
    expect(activeTurn(store.getState())?.text).toBe("流式答案");
    expect(store.getState().live).toBeNull();
  });

  it("passes live frames through transport and clears on durable step", () => {
    FakeSocket.reset();
    const scheduler = new FakeScheduler();
    const store = new ProjectionStore("s1");
    const sockets: FakeSocket[] = [];
    const transport = new MuxTransport(store, {
      sessionId: "s1",
      url: "ws://test/api/remote.mux",
      createSocket: (url) => {
        const socket = new FakeSocket(url);
        sockets.push(socket);
        return socket;
      },
      fetchPage: () => Promise.reject(new Error("unused")),
      setTimer: scheduler.setTimer,
      clearTimer: scheduler.clearTimer,
    });
    transport.connect();
    const socket = sockets[sockets.length - 1];
    socket.open();
    socket.receive(makeSnapshot({ seq: 4, activeText: "" }));
    socket.receive(liveFrame);
    expect(store.getState().live?.text).toBe("流");
    expect(activeTurn(store.getState())?.text).toBe("流");
    socket.receive(
      makeItem(5, [
        {
          key: "activeTurn",
          value: {
            turn: 1,
            turn_id: "t1",
            status: "running",
            started_at: 0,
            last_event_seq: 5,
            step: 2,
            text: "完整答案",
            reasoning: "",
          },
        },
      ]),
    );
    expect(activeTurn(store.getState())?.text).toBe("完整答案");
    expect(store.getState().live).toBeNull();
  });
});
