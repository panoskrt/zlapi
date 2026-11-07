import Dexie, { type Table } from "dexie";

class QueryStorageDatabase extends Dexie {
  entries!: Table<{ key: string; value: string }, string>;

  constructor() {
    super("zlapi-query-cache");
    this.version(1).stores({ entries: "&key" });
  }
}

const database = new QueryStorageDatabase();

function isLocalFallback(): boolean {
  return (
    typeof indexedDB === "undefined" && typeof localStorage !== "undefined"
  );
}

export const indexedDbStorage = {
  async getItem(key: string): Promise<string | null> {
    if (isLocalFallback()) {
      return localStorage.getItem(key);
    }

    const entry = await database.entries.get(key);
    return entry?.value ?? null;
  },
  async setItem(key: string, value: string): Promise<void> {
    if (isLocalFallback()) {
      localStorage.setItem(key, value);
      return;
    }

    await database.entries.put({ key, value });
  },
  async removeItem(key: string): Promise<void> {
    if (isLocalFallback()) {
      localStorage.removeItem(key);
      return;
    }

    await database.entries.delete(key);
  },
};
