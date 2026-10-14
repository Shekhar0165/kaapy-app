type Listener = () => void;

const listeners = new Set<Listener>();

/** Notifies mounted customer lists that customers changed (e.g. one was added). */
export function onCustomersChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitCustomersChanged(): void {
  listeners.forEach((listener) => listener());
}
