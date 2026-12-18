// In-memory stand-in for the parts of the Firebase Admin RTDB API the server engine uses:
// ref(), child(), get(), set(), update() (multi-path), remove() and transaction().
// Used by the tests and by the offline demo, which runs the real engine in the browser.
// Every operation resolves asynchronously (after a macrotask), so concurrent engine calls
// interleave the way they would against the real database. That lets tests catch races.

type Json = any;

const later: (fn: () => void) => void =
  typeof (globalThis as any).setImmediate === 'function'
    ? (fn) => (globalThis as any).setImmediate(fn)
    : (fn) => setTimeout(fn, 0);
const tick = () => new Promise<void>((resolve) => later(resolve));

function clone<T>(v: T): T {
  return v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T);
}

function splitPath(path: string): string[] {
  return path.split('/').filter(Boolean);
}

function isEmptyNode(v: Json): boolean {
  return (
    v === null ||
    v === undefined ||
    (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0)
  );
}

export class FakeSnapshot {
  private readonly value: Json;
  constructor(value: Json) {
    this.value = value;
  }
  exists(): boolean {
    return !isEmptyNode(this.value);
  }
  val(): Json {
    return this.exists() ? clone(this.value) : null;
  }
}

export class FakeRtdb {
  root: Json = {};
  /** Number of write operations (set/update/transaction commits), useful for assertions. */
  writes = 0;
  private listeners = new Set<() => void>();

  /** Called after every committed write (the demo re-renders from it). */
  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** A deep copy of the value at a path, read synchronously. */
  peek(path = ''): Json {
    return clone(this.read(splitPath(path)));
  }

  notify(): void {
    this.listeners.forEach((fn) => fn());
  }

  ref(path = ''): FakeRef {
    return new FakeRef(this, splitPath(path));
  }

  read(parts: string[]): Json {
    let node = this.root;
    for (const p of parts) {
      if (node === null || node === undefined || typeof node !== 'object') return null;
      node = node[p];
    }
    return node === undefined ? null : node;
  }

  write(parts: string[], value: Json): void {
    const v = clone(value);
    if (parts.length === 0) {
      this.root = isEmptyNode(v) ? {} : v;
      return;
    }
    if (v === null || v === undefined) {
      this.remove(parts);
      return;
    }
    let node = this.root;
    for (const p of parts.slice(0, -1)) {
      if (node[p] === null || node[p] === undefined || typeof node[p] !== 'object') node[p] = {};
      node = node[p];
    }
    node[parts[parts.length - 1]] = v;
  }

  private remove(parts: string[]): void {
    const chain: Array<{ parent: Json; key: string }> = [];
    let node = this.root;
    for (const p of parts) {
      if (node === null || node === undefined || typeof node !== 'object') return;
      chain.push({ parent: node, key: p });
      node = node[p];
    }
    const last = chain[chain.length - 1];
    if (Array.isArray(last.parent)) last.parent[Number(last.key)] = null;
    else delete last.parent[last.key];
    // RTDB has no empty nodes: prune now-empty ancestors
    for (let i = chain.length - 2; i >= 0; i--) {
      const { parent, key } = chain[i];
      if (isEmptyNode(parent[key])) delete parent[key];
      else break;
    }
  }
}

export class FakeRef {
  private readonly db: FakeRtdb;
  private readonly parts: string[];
  constructor(db: FakeRtdb, parts: string[]) {
    this.db = db;
    this.parts = parts;
  }

  get key(): string | null {
    return this.parts.length ? this.parts[this.parts.length - 1] : null;
  }

  child(path: string): FakeRef {
    return new FakeRef(this.db, [...this.parts, ...splitPath(path)]);
  }

  async get(): Promise<FakeSnapshot> {
    await tick();
    return new FakeSnapshot(clone(this.db.read(this.parts)));
  }

  async set(value: Json): Promise<void> {
    await tick();
    this.db.writes++;
    this.db.write(this.parts, value);
    this.db.notify();
  }

  async remove(): Promise<void> {
    await this.set(null);
  }

  async update(values: Record<string, Json>): Promise<void> {
    await tick();
    this.db.writes++;
    // RTDB rejects multi-path updates where one path is an ancestor of another
    const keys = Object.keys(values).map((k) => splitPath(k).join('/'));
    for (const a of keys) {
      for (const b of keys) {
        if (a !== b && b.startsWith(`${a}/`)) {
          throw new Error(`update(): path ${a} is an ancestor of ${b}`);
        }
      }
    }
    for (const [k, v] of Object.entries(values)) {
      this.db.write([...this.parts, ...splitPath(k)], v);
    }
    this.db.notify();
  }

  async transaction(
    fn: (current: Json) => Json
  ): Promise<{ committed: boolean; snapshot: FakeSnapshot }> {
    await tick();
    // Read-compute-write happens synchronously here, so it is atomic like a real transaction
    const current = clone(this.db.read(this.parts));
    const next = fn(current);
    if (next === undefined) {
      return { committed: false, snapshot: new FakeSnapshot(current) };
    }
    this.db.writes++;
    this.db.write(this.parts, next);
    this.db.notify();
    return { committed: true, snapshot: new FakeSnapshot(clone(this.db.read(this.parts))) };
  }
}
