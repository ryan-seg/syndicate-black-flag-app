// Minimal browser stubs (storage and a do-nothing canvas) so the offline demo runs under Node.
export const memStorage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => memStorage.get(k) ?? null,
  setItem: (k: string, v: string) => memStorage.set(k, String(v)),
  removeItem: (k: string) => memStorage.delete(k),
  clear: () => memStorage.clear(),
};
// Any drawing call is a no-op; any property can be set
const context = new Proxy({} as Record<string, unknown>, {
  get: (target, key) => (key in target ? target[key as string] : () => {}),
  set: (target, key, value) => ((target[key as string] = value), true),
});
(globalThis as any).document = {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => context,
    toDataURL: () => 'data:image/png;base64,',
  }),
};
