import { openDB, type IDBPDatabase, type IDBPTransaction } from 'idb';
import type { Data, Expense, Item, Purchase, Snapshot } from './types';
import type { Change } from './inventory';
import { migrateV1 } from './backup';

export const DB_NAME = 'pokeportfolio-v1'; // gleicher Name wie im Prototyp, damit Daten erhalten bleiben
const DB_VERSION = 3;
const STORES = ['items', 'purchases', 'snapshots', 'expenses'] as const;
type Store = (typeof STORES)[number];

let handle: Promise<IDBPDatabase> | null = null;

async function upgradeFromV1(tx: IDBPTransaction<unknown, string[], 'versionchange'>) {
  const old: any = {};
  const v1 = ['items', 'purchases', 'snapshots'] as const;
  for (const s of v1) old[s] = await tx.objectStore(s).getAll();
  const next = migrateV1(old);
  for (const s of v1) {
    await tx.objectStore(s).clear();
    for (const row of next[s]) await tx.objectStore(s).put(row);
  }
}

function db() {
  return (handle ??= openDB(DB_NAME, DB_VERSION, {
    async upgrade(d, oldVersion, _new, tx) {
      for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta'); // Einstellungen, Preisdatei, Produktliste
      if (oldVersion === 1) await upgradeFromV1(tx);
      if (oldVersion >= 1 && oldVersion < 3) {
        for (const item of await tx.objectStore('items').getAll()) {
          if (/Versiegelt/.test(item.condition)) await tx.objectStore('items').put({ ...item, condition: item.condition.replace('Versiegelt', 'Sealed') });
        }
      }
    },
    blocking() { handle?.then((d) => d.close()); handle = null; },
  }));
}

export async function loadAll(): Promise<Data> {
  const tx = (await db()).transaction([...STORES]);
  const [items, purchases, snapshots, expenses] = await Promise.all(STORES.map((s) => tx.objectStore(s).getAll()));
  return { items: items as Item[], purchases: purchases as Purchase[], snapshots: snapshots as Snapshot[], expenses: expenses as Expense[] };
}

/** Speichern und Löschen in EINER Transaktion. */
export async function apply(change: Change) {
  const tx = (await db()).transaction([...STORES], 'readwrite');
  const jobs: Promise<unknown>[] = [];
  for (const s of STORES) {
    for (const id of change.del[s] ?? []) jobs.push(tx.objectStore(s).delete(id));
    for (const row of change.put[s] ?? []) jobs.push(tx.objectStore(s).put(row));
  }
  await Promise.all([...jobs, tx.done]);
}

/** Speichert alles in EINER Transaktion: entweder komplett oder gar nicht. */
export async function write(changes: Partial<Data>, options: { replace?: boolean } = {}) {
  const tx = (await db()).transaction([...STORES], 'readwrite');
  const jobs: Promise<unknown>[] = [];
  for (const s of STORES) {
    if (options.replace) jobs.push(tx.objectStore(s).clear());
    for (const row of changes[s] ?? []) jobs.push(tx.objectStore(s).put(row));
  }
  await Promise.all([...jobs, tx.done]);
}

export async function removeRow(store: Store, id: string) {
  await (await db()).delete(store, id);
}

export async function removeItem(id: string) {
  const tx = (await db()).transaction([...STORES], 'readwrite');
  await tx.objectStore('items').delete(id);
  for (const s of ['purchases', 'snapshots'] as const) {
    for (const row of await tx.objectStore(s).getAll()) if (row.itemId === id) await tx.objectStore(s).delete(row.id);
  }
  await tx.done;
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db()).get('meta', key) as Promise<T | undefined>;
}
export async function setMeta(key: string, value: unknown) {
  await (await db()).put('meta', value, key);
}
