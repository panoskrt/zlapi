/* A recording fake of the maplibre-gl surface used by MapView (unit tests run without WebGL). */
type Handler = (e: unknown) => void;

interface FakeSource {
  data: unknown;
  setData: (d: unknown) => void;
}

export class Map {
  static instances: Map[] = [];
  readonly options: Record<string, unknown>;
  readonly sources = new globalThis.Map<string, FakeSource>();
  readonly layers = new globalThis.Map<string, Record<string, unknown>>();
  readonly layout = new globalThis.Map<string, string>();
  readonly handlers = new globalThis.Map<string, Handler[]>();
  readonly calls: { method: string; args: unknown[] }[] = [];
  minZoom = 0;
  zoom: number;

  constructor(options: Record<string, unknown>) {
    this.options = options;
    this.zoom = typeof options.zoom === 'number' ? options.zoom : 0;
    Map.instances.push(this);
    queueMicrotask(() => this.emit('load', {}));
  }

  on(event: string, handler: Handler): this {
    const list = this.handlers.get(event) ?? [];
    list.push(handler);
    this.handlers.set(event, list);
    return this;
  }

  emit(event: string, payload: unknown): void {
    for (const h of this.handlers.get(event) ?? []) h(payload);
  }

  addSource(id: string, spec: { data: unknown }): void {
    const src: FakeSource = {
      data: spec.data,
      setData: (d: unknown) => {
        src.data = d;
      },
    };
    this.sources.set(id, src);
  }

  getSource(id: string): FakeSource | undefined {
    return this.sources.get(id);
  }

  addLayer(layer: Record<string, unknown> & { id: string }): void {
    this.layers.set(layer.id, layer);
  }

  getLayer(id: string): Record<string, unknown> | undefined {
    return this.layers.get(id);
  }

  setLayoutProperty(id: string, prop: string, value: string): void {
    if (prop === 'visibility') this.layout.set(id, value);
  }

  setMinZoom(z: number): void {
    this.minZoom = z;
  }

  getZoom(): number {
    return this.zoom;
  }

  fitBounds(...args: unknown[]): void {
    this.calls.push({ method: 'fitBounds', args });
  }

  easeTo(...args: unknown[]): void {
    this.calls.push({ method: 'easeTo', args });
  }

  flyTo(...args: unknown[]): void {
    this.calls.push({ method: 'flyTo', args });
  }

  zoomIn(): void {
    this.calls.push({ method: 'zoomIn', args: [] });
  }

  zoomOut(): void {
    this.calls.push({ method: 'zoomOut', args: [] });
  }

  remove(): void {
    this.calls.push({ method: 'remove', args: [] });
  }
}

export class Marker {
  static instances: Marker[] = [];
  lngLat: [number, number] | null = null;
  removed = false;
  constructor(readonly options?: Record<string, unknown>) {
    Marker.instances.push(this);
  }
  setLngLat(p: [number, number]): this {
    this.lngLat = p;
    return this;
  }
  addTo(): this {
    return this;
  }
  remove(): this {
    this.removed = true;
    return this;
  }
}

export function setWorkerUrl(): void {
  // no-op
}

export function addProtocol(): void {
  // no-op
}

export function resetMapMock(): void {
  Map.instances = [];
  Marker.instances = [];
}
