import { requestJson } from "../../api";

export type ModelOption = {
  alias: string;
  name: string;
  provider: string;
  model: string;
  available: boolean;
};

export type ModelsState = {
  current: string;
  models: ModelOption[];
};

let selectTicket = 0;
let selectInFlight: AbortController | null = null;

function superseded(): Error {
  const error = new Error("model switch was superseded");
  error.name = "AbortError";
  return error;
}

export async function listModels(
  signal?: AbortSignal,
  sessionId?: string,
): Promise<ModelsState> {
  const suffix = sessionId
    ? `?sessionId=${encodeURIComponent(sessionId)}`
    : "";
  return requestJson<ModelsState>(`/api/models${suffix}`, {}, { signal });
}






export async function selectModel(
  alias: string,
  sessionId?: string,
): Promise<ModelsState> {
  selectInFlight?.abort();
  const controller = new AbortController();
  selectInFlight = controller;
  const ticket = ++selectTicket;
  try {
    const body = sessionId ? { alias, sessionId } : { alias };
    const state = await requestJson<ModelsState>(
      "/api/models/select",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      { signal: controller.signal },
    );
    if (ticket !== selectTicket) throw superseded();
    return state;
  } finally {
    if (selectInFlight === controller) selectInFlight = null;
  }
}
