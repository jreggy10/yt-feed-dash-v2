import { useSyncExternalStore } from 'react';

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface ToastState {
  text: string;
  action?: ToastAction;
  /** false while fading out — the text stays so it doesn't blank mid-fade */
  visible: boolean;
}

let current: ToastState | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Show a message; with an action (e.g. Undo) it stays up longer. */
export function toast(text: string, action?: ToastAction) {
  current = { text, action, visible: true };
  emit();
  clearTimeout(timer);
  timer = setTimeout(dismissToast, action ? 5000 : 2200);
}

export function dismissToast() {
  if (!current) return;
  current = { ...current, visible: false };
  emit();
}

export function useToast() {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => current,
  );
}
