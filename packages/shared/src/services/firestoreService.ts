import { FirebaseError } from 'firebase/app';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  onSnapshot,
  updateDoc,
  writeBatch,
  type DocumentData,
  type FieldValue,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import type {
  DomainType,
  StudyItem,
  StudyItemContentPatch,
  StudyItemInput,
  SubType,
} from '../types/study';

const ITEMS_COLLECTION = 'items';
const BATCH_CHUNK_SIZE = 400; // Firestore hard limit is 500 ops/batch

export interface BatchUpsertResult {
  createdCount: number;
  updatedCount: number;
  totalCount: number;
}

export function formatFirestoreError(err: unknown): string {
  if (err instanceof FirebaseError) {
    switch (err.code) {
      case 'permission-denied':
        return 'Không có quyền ghi dữ liệu lên Firestore. Hãy đăng nhập đúng tài khoản Google chủ sở hữu và kiểm tra Owner UID trong firestore.rules trên Firebase Console.';
      case 'unavailable':
        return 'Không thể kết nối Firestore lúc này (chế độ offline đang giữ dữ liệu cục bộ).';
      case 'unauthenticated':
        return 'Bạn cần đăng nhập Google trước khi thực hiện thao tác này.';
      default:
        return `Lỗi Firestore (${err.code}): ${err.message}`;
    }
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'Đã xảy ra lỗi không xác định khi thao tác với Firestore.';
}

function clampWeakScore(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.max(0, Math.min(3, Math.round(score)));
}

function parseGroupSortKey(group: string): { isNumeric: boolean; num: number; text: string } {
  const trimmed = group.trim();
  if (/^\d+$/.test(trimmed)) {
    return { isNumeric: true, num: Number(trimmed), text: trimmed };
  }
  return { isNumeric: false, num: Number.POSITIVE_INFINITY, text: trimmed.toLowerCase() };
}

const DOMAIN_ORDER: Record<DomainType, number> = {
  vocab: 0,
  grammar: 1,
  conjugation: 2,
  other: 3,
};

export function sortStudyItems(items: StudyItem[]): StudyItem[] {
  return [...items].sort((a, b) => {
    const dDiff = DOMAIN_ORDER[a.domain] - DOMAIN_ORDER[b.domain];
    if (dDiff !== 0) return dDiff;

    const ga = parseGroupSortKey(a.group);
    const gb = parseGroupSortKey(b.group);
    if (ga.isNumeric && gb.isNumeric && ga.num !== gb.num) {
      return ga.num - gb.num;
    }
    if (ga.isNumeric !== gb.isNumeric) {
      return ga.isNumeric ? -1 : 1;
    }
    const gTextDiff = ga.text.localeCompare(gb.text, 'vi');
    if (gTextDiff !== 0) return gTextDiff;

    return a.prompt.localeCompare(b.prompt, 'ja');
  });
}

function mapDocToStudyItem(id: string, data: DocumentData): StudyItem {
  const romaji = Array.isArray(data.romaji)
    ? data.romaji.filter((v): v is string => typeof v === 'string' && v.trim() !== '')
    : [];

  const item: StudyItem = {
    id,
    domain: (data.domain as DomainType) ?? 'vocab',
    subType: (data.subType as SubType) ?? 'other',
    group: typeof data.group === 'string' ? data.group : String(data.group ?? ''),
    groupTitle: typeof data.groupTitle === 'string' ? data.groupTitle : '',
    prompt: typeof data.prompt === 'string' ? data.prompt : '',
    romaji,
    meaning: typeof data.meaning === 'string' ? data.meaning : '',
    weakScore: clampWeakScore(Number(data.weakScore ?? 0)),
    starred: Boolean(data.starred),
    updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : 0,
  };

  if (typeof data.kana === 'string' && data.kana.trim() !== '') {
    item.kana = data.kana.trim();
  }
  if (typeof data.note === 'string' && data.note.trim() !== '') {
    item.note = data.note.trim();
  }

  return item;
}

/** Subscribe to all study items in Firestore (served immediately from local IndexedDB cache when offline). */
export function subscribeStudyItems(
  onData: (items: StudyItem[]) => void,
  onError: (message: string) => void,
): Unsubscribe {
  const colRef = collection(db, ITEMS_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const parsed = snapshot.docs.map((docSnap) =>
        mapDocToStudyItem(docSnap.id, docSnap.data()),
      );
      onData(sortStudyItems(parsed));
    },
    (err) => {
      onError(formatFirestoreError(err));
    },
  );
}

/**
 * Batch upsert items into Firestore in chunks of 400.
 * - Existing items: updates content fields ONLY and preserves existing `weakScore`.
 * - New items: sets `weakScore: 0`.
 */
export async function batchUpsertItems(
  incomingItems: StudyItemInput[],
  knownExistingIds?: ReadonlySet<string>,
  onProgress?: (processed: number, total: number) => void,
): Promise<BatchUpsertResult> {
  if (incomingItems.length === 0) {
    return { createdCount: 0, updatedCount: 0, totalCount: 0 };
  }

  // Deduplicate by deterministic id (last item wins if multiple files share the same item)
  const dedupedMap = new Map<string, StudyItemInput>();
  for (const item of incomingItems) {
    dedupedMap.set(item.id, item);
  }
  const uniqueItems = Array.from(dedupedMap.values());

  // Combine cached IDs with current Firestore snapshot to guarantee weakScore is never overwritten
  const existingIds = new Set<string>(knownExistingIds ?? []);
  try {
    const snap = await getDocs(collection(db, ITEMS_COLLECTION));
    snap.forEach((d) => existingIds.add(d.id));
  } catch {
    // If offline and cache read fails, rely on knownExistingIds passed from live subscription
  }

  const now = Date.now();
  let createdCount = 0;
  let updatedCount = 0;
  let processed = 0;

  for (let start = 0; start < uniqueItems.length; start += BATCH_CHUNK_SIZE) {
    const chunk = uniqueItems.slice(start, start + BATCH_CHUNK_SIZE);
    const batch = writeBatch(db);

    for (const item of chunk) {
      const docRef = doc(db, ITEMS_COLLECTION, item.id);
      const isExisting = existingIds.has(item.id);
      const cleanKana = item.kana?.trim();
      const cleanNote = item.note?.trim();

      if (isExisting) {
        const updatePayload: Record<string, unknown | FieldValue> = {
          id: item.id,
          domain: item.domain,
          subType: item.subType,
          group: item.group,
          groupTitle: item.groupTitle,
          prompt: item.prompt,
          romaji: item.romaji,
          meaning: item.meaning,
          kana: cleanKana ? cleanKana : deleteField(),
          note: cleanNote ? cleanNote : deleteField(),
          updatedAt: now,
        };
        // Merge without weakScore so existing weakScore stays intact
        batch.set(docRef, updatePayload, { merge: true });
        updatedCount += 1;
      } else {
        const createPayload: Record<string, unknown> = {
          id: item.id,
          domain: item.domain,
          subType: item.subType,
          group: item.group,
          groupTitle: item.groupTitle,
          prompt: item.prompt,
          romaji: item.romaji,
          meaning: item.meaning,
          weakScore: 0,
          updatedAt: now,
        };
        if (cleanKana) createPayload.kana = cleanKana;
        if (cleanNote) createPayload.note = cleanNote;
        batch.set(docRef, createPayload);
        createdCount += 1;
      }
    }

    await batch.commit();
    processed += chunk.length;
    onProgress?.(processed, uniqueItems.length);
  }

  return {
    createdCount,
    updatedCount,
    totalCount: uniqueItems.length,
  };
}

/** Update editable content fields of an item without touching weakScore. */
export async function updateStudyItemContent(
  id: string,
  patch: StudyItemContentPatch,
): Promise<void> {
  const docRef = doc(db, ITEMS_COLLECTION, id);
  const cleanKana = patch.kana?.trim();
  const cleanNote = patch.note?.trim();

  await updateDoc(docRef, {
    subType: patch.subType,
    groupTitle: patch.groupTitle.trim(),
    prompt: patch.prompt.trim(),
    romaji: patch.romaji.map((r) => r.trim()).filter(Boolean),
    meaning: patch.meaning.trim(),
    kana: cleanKana ? cleanKana : deleteField(),
    note: cleanNote ? cleanNote : deleteField(),
    updatedAt: Date.now(),
  });
}

/** Update weakScore (clamped to 0..3) for a single item. */
export async function updateItemWeakScore(id: string, nextWeakScore: number): Promise<void> {
  const docRef = doc(db, ITEMS_COLLECTION, id);
  await updateDoc(docRef, {
    weakScore: clampWeakScore(nextWeakScore),
    updatedAt: Date.now(),
  });
}

/** Batch update weakScores in chunks of 400 (used after Quiz / Falling sessions). */
export async function batchUpdateWeakScores(
  updates: Array<{ id: string; weakScore: number }>,
): Promise<void> {
  if (updates.length === 0) return;

  const now = Date.now();
  for (let start = 0; start < updates.length; start += BATCH_CHUNK_SIZE) {
    const chunk = updates.slice(start, start + BATCH_CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const u of chunk) {
      batch.update(doc(db, ITEMS_COLLECTION, u.id), {
        weakScore: clampWeakScore(u.weakScore),
        updatedAt: now,
      });
    }
    await batch.commit();
  }
}

/** Toggle starred bookmark state for a single item. */
export async function updateItemStarred(id: string, starred: boolean): Promise<void> {
  const docRef = doc(db, ITEMS_COLLECTION, id);
  await updateDoc(docRef, {
    starred: Boolean(starred),
    updatedAt: Date.now(),
  });
}

/** Rename groupTitle for all items in a given list (chunked 400/batch, preserves weakScore & starred). */
export async function renameStudyGroup(
  itemIds: readonly string[],
  newGroupTitle: string,
): Promise<void> {
  const cleanTitle = newGroupTitle.trim();
  if (!cleanTitle || itemIds.length === 0) return;

  const now = Date.now();
  for (let start = 0; start < itemIds.length; start += BATCH_CHUNK_SIZE) {
    const chunk = itemIds.slice(start, start + BATCH_CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const id of chunk) {
      batch.update(doc(db, ITEMS_COLLECTION, id), {
        groupTitle: cleanTitle,
        updatedAt: now,
      });
    }
    await batch.commit();
  }
}

/** Permanently delete a single study item by id. */
export async function deleteStudyItem(id: string): Promise<void> {
  await deleteDoc(doc(db, ITEMS_COLLECTION, id));
}
