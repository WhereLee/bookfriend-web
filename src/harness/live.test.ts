import { describe, expect, it } from "vitest";
import { ProtocolViolation, decodeServerFrame } from "./contract";
import { ProjectionStore } from "./store";
import { MuxTransport } from "./transport";
import { activeTurn, assistantDraft } from "./views";
import {
  FakeScheduler,
  FakeSocket,
  assistantEntry,
  makeItem,
  makeSnapshot,
  userEntry,
} from "./testing";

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

function activePatch(overrides: Record<string, unknown> = {}) {
  return {
    key: "activeTurn",
    value: {
      turn: 1,
      turn_id: "t1",
      status: "running",
      started_at: 0,
      last_event_seq: 5,
      step: 1,
      text: "",
      reasoning: "",
      ...overrides,
    },
  };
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

describe("live overlay lifecycle", () => {
  it("ignores late live frames when there is no active turn", () => {
    const store = new ProjectionStore("s1");
    store.proposeBaseline(makeSnapshot({ seq: 4, activeText: null }));
    store.acceptBaseline();
    expect(() => store.applyLive(decodedLive())).not.toThrow();
    expect(store.getState().live).toBeNull();
    expect(activeTurn(store.getState())).toBeNull();
  });

  it("clears the overlay without throwing when the turn ends or aborts", () => {
    const store = runningStore();
    store.applyLive(decodedLive({ step: 1, delta: "部分" }));
    expect(store.getState().live?.text).toBe("部分");
    expect(() =>
      store.applyItem(makeItem(5, [{ key: "activeTurn", value: null }])),
    ).not.toThrow();
    expect(store.getState().live).toBeNull();
    expect(activeTurn(store.getState())).toBeNull();
    expect(store.getState().cursor).toBe(5);

    const failing = runningStore();
    failing.applyLive(decodedLive({ step: 1, delta: "错误前" }));
    failing.fail("boom");
    expect(failing.getState().live).toBeNull();
    expect(failing.getState().status).toBe("error");
  });

  it("orders reasoning and text within a step and drops stale steps", () => {
    const store = runningStore();
    store.applyLive(decodedLive({ step: 1, kind: "reasoning", delta: "想" }));
    store.applyLive(decodedLive({ step: 1, kind: "text", delta: "答" }));
    store.applyLive(decodedLive({ step: 1, kind: "text", delta: "案" }));
    expect(activeTurn(store.getState())).toMatchObject({
      step: 1,
      reasoning: "想",
      text: "答案",
    });

    store.applyItem(makeItem(5, [activePatch({ step: 2 })]));
    expect(store.getState().live).toBeNull();
    expect(activeTurn(store.getState())?.step).toBe(2);

    store.applyLive(decodedLive({ step: 1, delta: "旧" }));
    expect(store.getState().live).toBeNull();
    store.applyLive(decodedLive({ step: 2, delta: "新" }));
    expect(activeTurn(store.getState())).toMatchObject({
      step: 2,
      text: "新",
    });
  });

  it("keeps the overlay through tool steps and clears it when durable text lands", () => {
    const store = runningStore();
    store.applyLive(decodedLive({ step: 1, delta: "先查" }));
    expect(activeTurn(store.getState())?.text).toBe("先查");

    const toolCall = {
      seq: 5,
      type: "tool/call",
      message: {
        role: "assistant",
        content: [
          { type: "tool-call", id: "c1", name: "search", arguments: "{}" },
        ],
      },
    };
    store.applyItem(
      makeItem(5, [
        activePatch({ step: 2 }),
        {
          key: "transcript",
          value: { messages: [toolCall] },
          stateVersion: 2,
          viewSchema: "transcript.v2",
        },
      ]),
    );
    expect(store.getState().live).toBeNull();
    store.applyLive(decodedLive({ step: 2, delta: "结果" }));
    expect(activeTurn(store.getState())?.text).toBe("结果");

    store.applyItem(
      makeItem(6, [
        {
          key: "transcript",
          value: {
            messages: [
              toolCall,
              {
                seq: 6,
                type: "tool/result",
                message: {
                  role: "tool",
                  content: [{ type: "text", text: "ok" }],
                  toolCallId: "c1",
                },
              },
            ],
          },
          stateVersion: 2,
          viewSchema: "transcript.v2",
        },
      ]),
    );
    expect(store.getState().live?.text).toBe("结果");
    store.applyItem(
      makeItem(7, [activePatch({ step: 2, text: "结果完成", last_event_seq: 7 })]),
    );
    expect(activeTurn(store.getState())?.text).toBe("结果完成");
    expect(store.getState().live).toBeNull();
  });

  it("keeps a newer-step overlay until the durable step resets text", () => {
    const store = runningStore();
    store.applyItem(
      makeItem(5, [activePatch({ step: 1, text: "上一步", last_event_seq: 5 })]),
    );
    store.applyLive(decodedLive({ step: 2, delta: "下一步" }));
    expect(store.getState().live?.step).toBe(2);
    expect(activeTurn(store.getState())?.text).toBe("上一步");

    store.applyItem(
      makeItem(6, [
        activePatch({ step: 2, text: "", reasoning: "", last_event_seq: 6 }),
      ]),
    );
    expect(activeTurn(store.getState())).toMatchObject({
      step: 2,
      text: "下一步",
    });
  });

  it("clears the overlay when entering repair and ignores live while repairing", () => {
    const store = runningStore();
    store.applyLive(decodedLive({ step: 1, delta: "旧" }));
    expect(store.getState().live?.text).toBe("旧");
    store.markRepairing();
    expect(store.getState().status).toBe("repairing");
    expect(store.getState().live).toBeNull();
    store.applyLive(decodedLive({ step: 1, delta: "边修边流" }));
    expect(store.getState().live).toBeNull();
  });

  it("keeps overlays isolated per tab and converges on durable rows", () => {
    const tabA = runningStore();
    const tabB = runningStore();
    tabA.applyLive(decodedLive({ step: 1, delta: "A" }));
    tabB.applyLive(decodedLive({ step: 1, delta: "B" }));
    expect(tabA.getState().live?.text).toBe("A");
    expect(tabB.getState().live?.text).toBe("B");

    const durable = makeItem(5, [
      activePatch({ step: 1, text: "完整", last_event_seq: 5 }),
      {
        key: "transcript",
        value: {
          messages: [
            userEntry(1, "hello", "u1"),
            assistantEntry(2, "hi"),
            assistantEntry(5, "完整"),
          ],
        },
        stateVersion: 2,
        viewSchema: "transcript.v2",
      },
    ]);
    tabA.applyItem(durable);
    tabB.applyItem(durable);
    expect(tabA.getState().live).toBeNull();
    expect(tabB.getState().live).toBeNull();
    expect(activeTurn(tabA.getState())?.text).toBe("完整");
    expect(activeTurn(tabB.getState())?.text).toBe("完整");
  });
});
