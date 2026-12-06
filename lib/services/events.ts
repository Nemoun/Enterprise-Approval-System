import "server-only";

type Listener = () => void;
const scope = globalThis as typeof globalThis & { approvalListeners?: Map<string, Set<Listener>> };
const listeners = scope.approvalListeners ??= new Map();

export function subscribe(userId: string, listener: Listener) {
  const channel = listeners.get(userId) ?? new Set();
  channel.add(listener);
  listeners.set(userId, channel);
  return () => {
    channel.delete(listener);
    if (!channel.size && listeners.get(userId) === channel) listeners.delete(userId);
  };
}

export function emitChange(userId: string) {
  for (const listener of listeners.get(userId) ?? []) listener();
}
