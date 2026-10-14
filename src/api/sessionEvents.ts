type Listener = () => void;

const listeners = new Set<Listener>();

/**
 * Fired when the stored session can no longer be refreshed (for example after
 * the password was changed on another device), so the UI can return to Welcome.
 */
export function onSessionExpired(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitSessionExpired(): void {
  listeners.forEach((listener) => listener());
}
