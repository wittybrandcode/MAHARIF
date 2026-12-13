import assert from 'node:assert/strict';
import test from 'node:test';
import { createStarterProject } from '../domain/projectFactory';
import { createProjectSnapshotRecord } from '../domain/projectSnapshots';
import {
  createProjectRepository,
  isQuotaExceededError,
  LocalStorageFallbackRepository,
  MemoryProjectRepository,
  resetIndexedDbConnectionCache,
} from './projectRepository';

let testProjectSeq = 0;

function makeProject(familyName: string, updatedAtOffsetMs = 0) {
  const base = createStarterProject();
  testProjectSeq += 1;
  const ts = new Date(Date.UTC(2026, 5, 1, 12, 0, 0) + updatedAtOffsetMs).toISOString();
  return {
    ...base,
    id: `proj_repo_test_${testProjectSeq}`,
    metadata: {
      ...base.metadata,
      familyName,
    },
    createdAt: ts,
    updatedAt: ts,
  };
}

class MockStorage implements Storage {
  private map = new Map<string, string>();
  quotaPredicate: ((key: string, value: string, store: Map<string, string>) => Error | null) | null = null;

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.quotaPredicate) {
      const err = this.quotaPredicate(key, value, this.map);
      if (err) throw err;
    }
    this.map.set(key, value);
  }
}

function withMockGlobals(
  overrides: { localStorage?: Storage | undefined; indexedDB?: IDBFactory | undefined },
  fn: () => Promise<void> | void,
) {
  const g = globalThis as unknown as {
    localStorage?: Storage;
    indexedDB?: IDBFactory;
  };
  const hadLocal = 'localStorage' in g;
  const prevLocal = g.localStorage;
  const hadIdb = 'indexedDB' in g;
  const prevIdb = g.indexedDB;

  const restore = () => {
    resetIndexedDbConnectionCache();
    if (hadLocal) g.localStorage = prevLocal;
    else delete g.localStorage;
    if (hadIdb) g.indexedDB = prevIdb;
    else delete g.indexedDB;
  };

  if ('localStorage' in overrides) {
    if (overrides.localStorage === undefined) delete g.localStorage;
    else g.localStorage = overrides.localStorage;
  }
  if ('indexedDB' in overrides) {
    if (overrides.indexedDB === undefined) delete g.indexedDB;
    else g.indexedDB = overrides.indexedDB;
  }

  try {
    const out = fn();
    if (out && typeof (out as Promise<void>).then === 'function') {
      return (out as Promise<void>).finally(restore);
    }
    restore();
    return out;
  } catch (err) {
    restore();
    throw err;
  }
}

test('LocalStorageFallbackRepository evicts snapshots on QuotaExceededError and retries saveProject', async () => {
  const storage = new MockStorage();
  const projectA = makeProject('Quota Font A', 1000);
  const projectB = makeProject('Quota Font B', 2000);

  await withMockGlobals({ localStorage: storage, indexedDB: undefined }, async () => {
    const repo = new LocalStorageFallbackRepository();
    await repo.saveProject(projectA);
    const snap = createProjectSnapshotRecord(projectA, 'Snap 1', 'manual');
    await repo.saveSnapshot(snap);
    assert.ok(storage.getItem('maharif_project_snapshots_v1'));

    // Fail writes to project key whenever snapshots are still taking up space
    storage.quotaPredicate = (key, _val, store) => {
      if (key === 'arabic_font_studio_projects_v1' && store.has('maharif_project_snapshots_v1')) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        return err;
      }
      return null;
    };

    await repo.saveProject(projectB);

    // Snapshots evicted automatically; both projects preserved
    assert.equal(storage.getItem('maharif_project_snapshots_v1'), null);
    const loaded = await repo.loadAll();
    assert.equal(loaded.projects.length, 2);
    assert.equal(loaded.storageBackend, 'localstorage');
  });
});

test('LocalStorageFallbackRepository throws clear quota error when space remains full after eviction', async () => {
  const storage = new MockStorage();
  const projectA = makeProject('Full Disk Font');
  await withMockGlobals({ localStorage: storage, indexedDB: undefined }, async () => {
    const repo = new LocalStorageFallbackRepository();
    await repo.saveProject(projectA);

    storage.quotaPredicate = () => {
      const err = new Error('Storage full');
      (err as unknown as { code: number }).code = 22;
      return err;
    };

    await assert.rejects(
      () => repo.saveProject(makeProject('Too Big')),
      /Browser storage quota exceeded/i,
    );
    assert.equal(isQuotaExceededError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' }), true);
    assert.equal(isQuotaExceededError({ code: 1014 }), true);
  });
});

test('LocalStorageFallbackRepository isolates corrupted neighbor records and supports partial single-project save', async () => {
  const storage = new MockStorage();
  const validA = makeProject('Valid Alpha', 1000);
  const validB = makeProject('Valid Beta', 3000);
  const corruptedRecord = { id: 'corrupt-id', metadata: { familyName: 'Broken' } };

  storage.setItem(
    'arabic_font_studio_projects_v1',
    JSON.stringify([corruptedRecord, validA]),
  );

  await withMockGlobals({ localStorage: storage, indexedDB: undefined }, async () => {
    const repo = new LocalStorageFallbackRepository();
    // Partial save adds validB without failing due to corruptedRecord
    await repo.saveProject(validB);

    const loaded = await repo.loadAll();
    assert.equal(loaded.projects.length, 2);
    assert.equal(loaded.projects[0].id, validB.id);
    assert.equal(loaded.projects[1].id, validA.id);
    assert.equal(loaded.recoveredCorruptedCount, 1);

    // Snapshot pruning & cascade deleteProject
    for (let i = 0; i < 4; i += 1) {
      await repo.saveSnapshot(
        createProjectSnapshotRecord(validA, `S-${i}`, 'manual'),
        2,
      );
    }
    await repo.saveSnapshot(createProjectSnapshotRecord(validB, 'Other Snap', 'manual'), 2);
    assert.equal((await repo.listSnapshots(validA.id)).length, 2);
    assert.equal((await repo.listSnapshots(validB.id)).length, 1);

    await repo.deleteProject(validA.id);
    assert.equal((await repo.listSnapshots(validA.id)).length, 0);
    assert.equal((await repo.listSnapshots(validB.id)).length, 1);
  });
});

interface FakeIdbControl {
  failOpenError: boolean;
  blockOpen: boolean;
  abortNextTx: boolean;
  errorNextTx: boolean;
  lastDb: { onclose: (() => void) | null } | null;
}

function createFakeIndexedDb(control: FakeIdbControl): IDBFactory {
  const stores = new Map<string, Map<string, unknown>>([
    ['projects', new Map()],
    ['meta', new Map()],
    ['maharif_snapshots', new Map()],
  ]);

  const makeReq = () => {
    const req: Record<string, unknown> = {
      result: undefined,
      error: null,
      onsuccess: null,
      onerror: null,
    };
    return req;
  };

  const makeFakeDb = (): IDBDatabase => {
    const dbObj: Record<string, unknown> = {
      objectStoreNames: {
        contains: (name: string) => stores.has(name),
      },
      createObjectStore: (name: string) => {
        if (!stores.has(name)) stores.set(name, new Map());
        return { createIndex: () => ({}) };
      },
      close: () => {},
      onversionchange: null,
      onclose: null,
      transaction: (storeNames: string | string[]) => {
        const names = Array.isArray(storeNames) ? storeNames : [storeNames];
        for (const n of names) {
          if (!stores.has(n)) stores.set(n, new Map());
        }
        const tx: Record<string, unknown> = {
          error: null,
          oncomplete: null,
          onerror: null,
          onabort: null,
          objectStore: (name: string) => {
            const store = stores.get(name)!;
            return {
              indexNames: { contains: () => name === 'maharif_snapshots' },
              index: () => ({
                getAll: (projectId: string) => {
                  const req = makeReq();
                  queueMicrotask(() => {
                    if (control.abortNextTx) return;
                    req.result = Array.from(store.values()).filter(
                      (s) => (s as { projectId?: string }).projectId === projectId,
                    );
                    (req.onsuccess as (() => void) | null)?.();
                  });
                  return req;
                },
              }),
              getAll: () => {
                const req = makeReq();
                queueMicrotask(() => {
                  if (control.abortNextTx) return;
                  req.result = Array.from(store.values());
                  (req.onsuccess as (() => void) | null)?.();
                });
                return req;
              },
              get: (key: string) => {
                const req = makeReq();
                queueMicrotask(() => {
                  if (control.abortNextTx) return;
                  req.result = store.get(key);
                  (req.onsuccess as (() => void) | null)?.();
                });
                return req;
              },
              put: (value: Record<string, unknown>) => {
                const key = String(value.id ?? value.key);
                store.set(key, structuredClone(value));
              },
              delete: (key: string) => {
                store.delete(key);
              },
            };
          },
        };

        queueMicrotask(() => {
          if (control.abortNextTx) {
            control.abortNextTx = false;
            tx.error = new Error('Mock transaction aborted');
            (tx.onabort as (() => void) | null)?.();
            return;
          }
          if (control.errorNextTx) {
            control.errorNextTx = false;
            tx.error = new Error('Mock transaction error');
            (tx.onerror as (() => void) | null)?.();
            return;
          }
          (tx.oncomplete as (() => void) | null)?.();
        });

        return tx as unknown as IDBTransaction;
      },
    };
    control.lastDb = dbObj as { onclose: (() => void) | null };
    return dbObj as unknown as IDBDatabase;
  };

  return {
    open: () => {
      const req: Record<string, unknown> = {
        result: null,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };
      queueMicrotask(() => {
        if (control.failOpenError) {
          control.failOpenError = false;
          req.error = new Error('Mock IndexedDB open error');
          (req.onerror as (() => void) | null)?.();
          return;
        }
        if (control.blockOpen) {
          control.blockOpen = false;
          (req.onblocked as (() => void) | null)?.();
          return;
        }
        const db = makeFakeDb();
        req.result = db;
        (req.onupgradeneeded as (() => void) | null)?.();
        (req.onsuccess as (() => void) | null)?.();
      });
      return req as unknown as IDBOpenDBRequest;
    },
  } as unknown as IDBFactory;
}

test('IndexedDbProjectRepository handles open errors, blocked, tx abort/error, and onclose reconnection', async () => {
  const control: FakeIdbControl = {
    failOpenError: true,
    blockOpen: false,
    abortNextTx: false,
    errorNextTx: false,
    lastDb: null,
  };
  const fakeIdb = createFakeIndexedDb(control);

  await withMockGlobals({ indexedDB: fakeIdb, localStorage: undefined }, async () => {
    resetIndexedDbConnectionCache();
    const repo = createProjectRepository();

    // 1. Open onerror rejects cleanly and resets cached promise
    await assert.rejects(() => repo.loadAll(), /Mock IndexedDB open error/);

    // 2. Open onblocked rejects cleanly and resets cached promise
    control.blockOpen = true;
    await assert.rejects(() => repo.loadAll(), /blocked/i);

    // 3. Recovery succeeds after transient open errors
    const project = makeProject('IDB Valid');
    await repo.saveProject(project);
    const loaded = await repo.loadAll();
    assert.equal(loaded.storageBackend, 'indexeddb');
    assert.equal(loaded.projects.length, 1);

    // 4. Transaction onabort & onerror propagate reliably
    control.abortNextTx = true;
    await assert.rejects(() => repo.saveProject(project), /Mock transaction aborted/);

    control.errorNextTx = true;
    await assert.rejects(() => repo.saveProject(project), /Mock transaction error/);

    // 5. Connection close resets cached promise and transparently reopens on next call
    const firstDb = control.lastDb;
    firstDb?.onclose?.();
    const snap = createProjectSnapshotRecord(project, 'IDB Snap', 'manual');
    const kept = await repo.saveSnapshot(snap);
    assert.equal(kept.length, 1);
    assert.notEqual(control.lastDb, firstDb);
  });
});

test('createProjectRepository selects MemoryProjectRepository when browser storage APIs are absent', async () => {
  await withMockGlobals({ indexedDB: undefined, localStorage: undefined }, async () => {
    const repo = createProjectRepository();
    assert.ok(repo instanceof MemoryProjectRepository);
    const project = makeProject('Memory Fallback');
    await repo.saveProject(project);
    const loaded = await repo.loadAll();
    assert.equal(loaded.storageBackend, 'memory');
    assert.equal(loaded.projects.length, 1);
  });
});
