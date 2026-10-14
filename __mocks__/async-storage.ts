const storage = new Map<string, string>();

export default {
  clear: async () => {
    storage.clear();
  },
  getAllKeys: async () => Array.from(storage.keys()),
  getItem: async (key: string) => storage.get(key) ?? null,
  removeItem: async (key: string) => {
    storage.delete(key);
  },
  setItem: async (key: string, value: string) => {
    storage.set(key, value);
  },
  multiGet: async (keys: string[]) => keys.map((key) => [key, storage.get(key) ?? null]),
  multiSet: async (pairs: [string, string][]) => {
    pairs.forEach(([key, value]) => storage.set(key, value));
  },
};
