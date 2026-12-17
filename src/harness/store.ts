import {
  PROJECTION_KEYS,
  ProtocolViolation,
  type ItemFrame,
  type LiveFrame,
  type OpenFrame,
  type Patch,
  type ProjectionKey,
  type TranscriptView,
  type TurnView,
} from "./contract";

export type ConnectionStatus =
  | "connecting"
  | "awaiting_accept"
  | "live"
  | "repairing"
  | "reconnecting"
  | "ended"
  | "error";

export type PendingSubmission = {
  clientMessageId: string;
  text: string;
  state: "sending" | "accepted" | "failed";
  error?: string;
};

export type ProjectionRow = { value: unknown; seq: number };

export type LiveTurn = {
  turn: number;
  step: number;
  text: string;
  reasoning: string;
};

export type ProjectionState = {
  sessionId: string;
  status: ConnectionStatus;
  generation: number;
  cursor: number;
  rows: Readonly<Partial<Record<ProjectionKey, ProjectionRow>>>;
  pending: readonly PendingSubmission[];
  repairs: number;
  lastError: string | null;
  endReason: string | null;
  live?: LiveTurn | null;
};

type Listener = () => void;

type ItemResult = "applied" | "ignored" | "gap";

function activeTurnView(
  rows: Partial<Record<ProjectionKey, ProjectionRow>>,
): TurnView | null {
  const value = rows.activeTurn?.value;
  if (typeof value !== "object" || value === null) return null;
  const turn = value as Partial<TurnView>;
  if (
    typeof turn.turn !== "number" ||
    typeof turn.status !== "string" ||
    typeof turn.step !== "number" ||
    typeof turn.text !== "string" ||
    typeof turn.reasoning !== "string"
  ) {
    return null;
  }
  return turn as TurnView;
}

export class ProjectionStore {
  private state: ProjectionState;
  private pendingBaseline: OpenFrame | null = null;
  private allowRewind = false;
  private readonly listeners = new Set<Listener>();

  constructor(sessionId: string) {
    this.state = {
      sessionId,
      status: "connecting",
      generation: 0,
      cursor: 0,
      rows: {},
      pending: [],
      repairs: 0,
      lastError: null,
      endReason: null,
      live: null,
    };
  }

  getState(): ProjectionState {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private update(patch: Partial<ProjectionState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of [...this.listeners]) listener();
  }

  markConnecting(): void {
    if (this.state.status === "ended" || this.state.status === "error") return;
    this.update({ status: "connecting", lastError: null });
  }

  markReconnecting(): void {
    if (this.state.status === "ended" || this.state.status === "error") return;
    this.pendingBaseline = null;
    this.update({ status: "reconnecting", live: null });
  }


  markResync(): void {
    if (this.state.status === "ended" || this.state.status === "error") return;
    this.pendingBaseline = null;
    this.allowRewind = true;
    this.update({ status: "reconnecting", endReason: null, live: null });
  }

  markRepairing(): void {
    this.update({ status: "repairing", live: null });
  }

  fail(message: string): void {
    this.pendingBaseline = null;
    this.update({ status: "error", lastError: message, live: null });
  }

  end(reason: string): void {
    this.pendingBaseline = null;
    this.update({ status: "ended", endReason: reason, live: null });
  }

  get pendingBaselineFrame(): OpenFrame | null {
    return this.pendingBaseline;
  }


  proposeBaseline(frame: OpenFrame): void {
    if (this.state.status === "ended" || this.state.status === "error") {
      throw new ProtocolViolation("baseline is not accepted in a terminal state");
    }
    const snapshot = frame.snapshot;
    for (const key of Object.keys(snapshot.projections)) {
      if (!(PROJECTION_KEYS as readonly string[]).includes(key)) {
        throw new ProtocolViolation(`snapshot projection key ${key} is outside the contract`);
      }
    }
    if (frame.generation < this.state.generation) {
      throw new ProtocolViolation("baseline generation is stale");
    }
    this.pendingBaseline = frame;
    this.update({ status: "awaiting_accept", lastError: null });
  }


  acceptBaseline(generation?: number, seq?: number, options: { rewind?: boolean } = {}): void {
    const frame = this.pendingBaseline;
    if (frame === null) {
      throw new ProtocolViolation("no baseline to accept");
    }
    if (generation !== undefined && generation !== frame.generation) {
      throw new ProtocolViolation("accept generation does not match the baseline");
    }
    if (seq !== undefined && seq !== frame.seq) {
      throw new ProtocolViolation("accept seq does not match the baseline");
    }
    const baselineSeq = frame.seq;
    const rewind = options.rewind === true || this.allowRewind;
    this.allowRewind = false;
    if (!rewind && baselineSeq < this.state.cursor) {
      throw new ProtocolViolation("baseline seq is behind the cursor");
    }
    let rows: Partial<Record<ProjectionKey, ProjectionRow>>;
    if (rewind) {


      rows = {};
      for (const key of PROJECTION_KEYS) {
        const entry = frame.snapshot.projections[key];
        if (entry !== undefined) {
          rows[key] = { value: entry.value, seq: baselineSeq };
        }
      }
    } else {
      rows = { ...this.state.rows };
      for (const key of PROJECTION_KEYS) {
        const entry = frame.snapshot.projections[key];
        if (entry === undefined) {
          const row = rows[key];
          if (row !== undefined && row.seq <= baselineSeq) delete rows[key];
          continue;
        }
        const existing = rows[key];
        if (existing !== undefined && existing.seq > baselineSeq) continue;
        rows[key] = { value: entry.value, seq: baselineSeq };
      }
    }
    this.pendingBaseline = null;
    this.update({
      status: "live",
      generation: frame.generation,
      cursor: baselineSeq,
      rows,
      lastError: null,
      endReason: null,
      live: null,
    });
    this.reconcilePending();
  }

  applyItem(frame: ItemFrame): ItemResult {
    const state = this.state;
    if (frame.generation !== state.generation) {
      if (frame.generation < state.generation) return "ignored";
      throw new ProtocolViolation("item generation is ahead of the connection");
    }
    if (state.status === "awaiting_accept") {
      throw new ProtocolViolation("item arrived before accept");
    }
    if (state.status !== "live") return "ignored";
    if (frame.seq <= state.cursor) return "ignored";
    if (frame.seq > state.cursor + 1) return "gap";
    const rows = this.rowsWithPatches(frame.patches, frame.seq);
    this.update({
      rows,
      cursor: frame.seq,
      live: this.reconcileLive(rows, this.state.live),
    });
    this.reconcilePending();
    return "applied";
  }

  applyLive(frame: LiveFrame): void {
    const state = this.state;
    if (state.status !== "live") return;
    if (frame.generation !== state.generation) return;
    if (frame.sessionId !== state.sessionId) return;
    const active = activeTurnView(state.rows);
    if (active === null) return;
    if (active.turn !== frame.turn) return;
    if (active.status !== "running") return;
    if (active.step > frame.step) return;
    if (
      active.step === frame.step &&
      (active.text.length > 0 || active.reasoning.length > 0)
    ) {
      return;
    }
    const current = state.live;
    if (
      current === undefined ||
      current === null ||
      current.turn !== frame.turn ||
      current.step !== frame.step
    ) {
      this.update({
        live: {
          turn: frame.turn,
          step: frame.step,
          text: frame.kind === "text" ? frame.delta : "",
          reasoning: frame.kind === "reasoning" ? frame.delta : "",
        },
      });
      return;
    }
    this.update({
      live: {
        ...current,
        text:
          frame.kind === "text" ? current.text + frame.delta : current.text,
        reasoning:
          frame.kind === "reasoning"
            ? current.reasoning + frame.delta
            : current.reasoning,
      },
    });
  }

  applyRepair(frame: ItemFrame): void {
    const state = this.state;
    if (state.status !== "repairing") {
      throw new ProtocolViolation("repair is not expected in this state");
    }
    if (frame.generation !== state.generation) {
      throw new ProtocolViolation("repair generation is not current");
    }
    if (!frame.repair) {
      throw new ProtocolViolation("repair frame is missing its flag");
    }
    if (frame.seq < state.cursor) {
      throw new ProtocolViolation("repair page is behind the cursor");
    }
    const covered = new Set(frame.patches.map((patch) => patch.key));
    const missing = Object.keys(state.rows).filter((key) => !covered.has(key as ProjectionKey));
    if (missing.length > 0) {
      throw new ProtocolViolation(
        `repair page does not cover applied projections: ${missing.sort().join(", ")}`,
      );
    }
    const rows = this.rowsWithPatches(frame.patches, frame.seq);
    this.update({
      cursor: frame.seq,
      status: "live",
      repairs: state.repairs + 1,
      rows,
      live: null,
    });
    this.reconcilePending();
  }

  private reconcileLive(
    rows: Partial<Record<ProjectionKey, ProjectionRow>>,
    live: LiveTurn | null | undefined,
  ): LiveTurn | null {
    if (live === undefined || live === null) return null;
    const active = activeTurnView(rows);
    if (active === null || active.status !== "running") return null;
    if (active.turn !== live.turn) return null;
    if (active.step > live.step) return null;
    if (
      active.step === live.step &&
      (active.text.length > 0 || active.reasoning.length > 0)
    ) {
      return null;
    }
    return live;
  }

  private rowsWithPatches(
    patches: Patch[],
    seq: number,
  ): Partial<Record<ProjectionKey, ProjectionRow>> {
    const rows: Partial<Record<ProjectionKey, ProjectionRow>> = {
      ...this.state.rows,
    };
    for (const patch of patches) {
      rows[patch.key] = { value: patch.value, seq };
    }
    return rows;
  }

  addPending(clientMessageId: string, text: string): void {
    if (this.state.pending.some((item) => item.clientMessageId === clientMessageId)) {
      return;
    }
    this.update({
      pending: [
        ...this.state.pending,
        { clientMessageId, text, state: "sending" },
      ],
    });
  }

  markAccepted(clientMessageId: string): void {
    this.update({
      pending: this.state.pending.map((item) =>
        item.clientMessageId === clientMessageId
          ? { ...item, state: "accepted" }
          : item,
      ),
    });
  }

  markFailed(clientMessageId: string, error: string): void {
    this.update({
      pending: this.state.pending.map((item) =>
        item.clientMessageId === clientMessageId
          ? { ...item, state: "failed", error }
          : item,
      ),
    });
  }

  clearFailed(): void {
    this.update({
      pending: this.state.pending.filter((item) => item.state !== "failed"),
    });
  }

  private reconcilePending(): void {
    if (this.state.pending.length === 0) return;
    const row = this.state.rows.transcript;
    if (row === undefined) return;
    const transcript = row.value as TranscriptView | undefined;
    if (!transcript || !Array.isArray(transcript.messages)) {


      console.warn(
        "[harness] transcript view is malformed; pending echoes kept until a valid view arrives",
      );
      return;
    }
    const durableIds = new Set<string>();
    for (const entry of transcript.messages) {
      const id = entry.message?.id;
      if (typeof id === "string" && id) durableIds.add(id);
    }
    const pending = this.state.pending.filter(
      (item) => !durableIds.has(item.clientMessageId),
    );
    if (pending.length !== this.state.pending.length) {
      this.update({ pending });
    }
  }
}
