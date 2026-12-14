export type SendKeyInput = {
  key: string;
  shiftKey: boolean;

  isComposing?: boolean;
};





export function isSendEnter(event: SendKeyInput): boolean {
  if (event.key !== "Enter" || event.shiftKey) return false;
  return event.isComposing !== true;
}
