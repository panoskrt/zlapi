/* Fake uPlot: jsdom has no canvas. Records instances so tests can drive the cursor hook. */
interface Opts {
  hooks?: { setCursor?: ((u: FakePlot) => void)[] };
}

export class FakePlot {
  static instances: FakePlot[] = [];
  cursor: { idx: number | null } = { idx: null };
  constructor(
    readonly opts: Opts,
    readonly data: number[][],
  ) {
    FakePlot.instances.push(this);
  }
  /** Simulates hovering the data point at `idx`. */
  hover(idx: number | null): void {
    this.cursor.idx = idx;
    for (const h of this.opts.hooks?.setCursor ?? []) h(this);
  }
  setCursor(): void {
    // no-op
  }
  valToPos(v: number): number {
    return v;
  }
  setSize(): void {
    // no-op
  }
  destroy(): void {
    // no-op
  }
}

// uPlot is consumed as a default import.
// eslint-disable-next-line no-restricted-syntax
export default FakePlot;
