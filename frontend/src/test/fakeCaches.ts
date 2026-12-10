/** Minimal in-memory Cache Storage (jsdom has none) for offline-map tests. */
export class FakeCaches {
  readonly stores = new Map<string, Map<string, ArrayBuffer>>();

  private store(name: string) {
    let s = this.stores.get(name);
    if (!s) this.stores.set(name, (s = new Map<string, ArrayBuffer>()));
    return s;
  }

  open(name: string): Promise<Cache> {
    const s = this.store(name);
    const url = (req: RequestInfo | URL) =>
      new URL(typeof req === 'string' || req instanceof URL ? req : req.url, 'http://localhost/')
        .href;
    const cache = {
      match: (req: RequestInfo | URL) => {
        const data = s.get(url(req));
        return Promise.resolve(data ? new Response(data.slice(0)) : undefined);
      },
      put: async (req: RequestInfo | URL, res: Response) => {
        s.set(url(req), await res.arrayBuffer());
      },
      delete: (req: RequestInfo | URL) => Promise.resolve(s.delete(url(req))),
      keys: () => Promise.resolve([...s.keys()].map((k) => new Request(k))),
    };
    return Promise.resolve(cache as unknown as Cache);
  }

  async match(req: RequestInfo | URL, options?: { cacheName?: string }) {
    const name = options?.cacheName;
    if (name === undefined || !this.stores.has(name)) return undefined;
    return (await this.open(name)).match(req);
  }

  delete(name: string): Promise<boolean> {
    return Promise.resolve(this.stores.delete(name));
  }

  keys(name: string): string[] {
    return [...(this.stores.get(name)?.keys() ?? [])].map((k) => new URL(k).pathname);
  }
}
