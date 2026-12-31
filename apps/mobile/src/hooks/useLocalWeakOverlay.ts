import { useCallback, useMemo, useState } from 'react';
import type {
  DomainType,
  StudyDataStats,
  StudyItem,
  StudyItemContentPatch,
} from '@nihongo/shared';

const LOCAL_OVERRIDES_LS_KEY = 'nihongo-mobile-overrides-v2';
const LEGACY_WEAK_LS_KEY = 'nihongo-mobile-weak-overlay-v1';

interface LocalOverridesState {
  weak: Record<string, number>;
  starred: Record<string, boolean>;
  edits: Record<string, Partial<StudyItemContentPatch>>;
  groupTitles: Record<string, string>; // key: `${domain}::${group}`
}

const EMPTY_OVERRIDES: LocalOverridesState = {
  weak: {},
  starred: {},
  edits: {},
  groupTitles: {},
};

function loadOverrides(): LocalOverridesState {
  if (typeof window === 'undefined') return EMPTY_OVERRIDES;
  try {
    const raw = window.localStorage.getItem(LOCAL_OVERRIDES_LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalOverridesState>;
      return {
        weak: parsed.weak && typeof parsed.weak === 'object' ? parsed.weak : {},
        starred: parsed.starred && typeof parsed.starred === 'object' ? parsed.starred : {},
        edits: parsed.edits && typeof parsed.edits === 'object' ? parsed.edits : {},
        groupTitles:
          parsed.groupTitles && typeof parsed.groupTitles === 'object'
            ? parsed.groupTitles
            : {},
      };
    }
    // Migrate legacy weak overlay if present
    const legacyRaw = window.localStorage.getItem(LEGACY_WEAK_LS_KEY);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw) as Record<string, unknown>;
      const weak: Record<string, number> = {};
      for (const [k, v] of Object.entries(parsed)) {
        const n = Number(v);
        if (Number.isFinite(n)) weak[k] = Math.max(0, Math.min(3, Math.round(n)));
      }
      return { ...EMPTY_OVERRIDES, weak };
    }
  } catch {
    // Ignore corrupt localStorage
  }
  return EMPTY_OVERRIDES;
}

function saveOverrides(state: LocalOverridesState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_OVERRIDES_LS_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Overlays locally saved weakScore, starred bookmarks, item content edits, and renamed
 * list titles on top of Firestore data so every action works smoothly on Android offline/guest.
 */
export function useLocalWeakOverlay(baseItems: StudyItem[]) {
  const [overrides, setOverrides] = useState<LocalOverridesState>(() => loadOverrides());

  const updateAndSave = useCallback(
    (updater: (prev: LocalOverridesState) => LocalOverridesState) => {
      setOverrides((prev) => {
        const next = updater(prev);
        saveOverrides(next);
        return next;
      });
    },
    [],
  );

  const setLocalWeakScore = useCallback(
    (id: string, score: number) => {
      const clamped = Math.max(0, Math.min(3, Math.round(score)));
      updateAndSave((prev) =>
        prev.weak[id] === clamped
          ? prev
          : { ...prev, weak: { ...prev.weak, [id]: clamped } },
      );
    },
    [updateAndSave],
  );

  const setLocalStarred = useCallback(
    (id: string, starred: boolean) => {
      updateAndSave((prev) =>
        prev.starred[id] === starred
          ? prev
          : { ...prev, starred: { ...prev.starred, [id]: starred } },
      );
    },
    [updateAndSave],
  );

  const setLocalItemEdit = useCallback(
    (id: string, patch: StudyItemContentPatch) => {
      updateAndSave((prev) => ({
        ...prev,
        edits: { ...prev.edits, [id]: patch },
      }));
    },
    [updateAndSave],
  );

  const setLocalGroupTitle = useCallback(
    (domain: DomainType, group: string, newTitle: string) => {
      const key = `${domain}::${group}`;
      const clean = newTitle.trim();
      if (!clean) return;
      updateAndSave((prev) => ({
        ...prev,
        groupTitles: { ...prev.groupTitles, [key]: clean },
      }));
    },
    [updateAndSave],
  );

  const clearLocalWeakOverlay = useCallback(() => {
    setOverrides(EMPTY_OVERRIDES);
    saveOverrides(EMPTY_OVERRIDES);
  }, []);

  const mergedItems = useMemo<StudyItem[]>(() => {
    return baseItems.map((item) => {
      const weak = overrides.weak[item.id];
      const starred = overrides.starred[item.id];
      const edit = overrides.edits[item.id];
      const renamedTitle = overrides.groupTitles[`${item.domain}::${item.group}`];

      if (
        weak === undefined &&
        starred === undefined &&
        edit === undefined &&
        renamedTitle === undefined
      ) {
        return item;
      }

      const next: StudyItem = {
        ...item,
        ...(edit ?? {}),
        ...(renamedTitle !== undefined ? { groupTitle: renamedTitle } : {}),
        ...(weak !== undefined ? { weakScore: weak } : {}),
        ...(starred !== undefined ? { starred } : {}),
      };
      return next;
    });
  }, [baseItems, overrides]);

  const mergedItemMap = useMemo(() => {
    const map = new Map<string, StudyItem>();
    for (const item of mergedItems) {
      map.set(item.id, item);
    }
    return map;
  }, [mergedItems]);

  const mergedStats = useMemo<StudyDataStats>(() => {
    const byDomain: Record<DomainType, number> = {
      vocab: 0,
      grammar: 0,
      conjugation: 0,
      other: 0,
    };
    const weakByDomain: Record<DomainType, number> = {
      vocab: 0,
      grammar: 0,
      conjugation: 0,
      other: 0,
    };
    const starredByDomain: Record<DomainType, number> = {
      vocab: 0,
      grammar: 0,
      conjugation: 0,
      other: 0,
    };
    let weakTotal = 0;
    let starredTotal = 0;

    for (const item of mergedItems) {
      byDomain[item.domain] += 1;
      if (item.weakScore > 0) {
        weakTotal += 1;
        weakByDomain[item.domain] += 1;
      }
      if (item.starred) {
        starredTotal += 1;
        starredByDomain[item.domain] += 1;
      }
    }

    return {
      total: mergedItems.length,
      weakTotal,
      starredTotal,
      byDomain,
      weakByDomain,
      starredByDomain,
    };
  }, [mergedItems]);

  const localOverrideCount =
    Object.keys(overrides.weak).length +
    Object.keys(overrides.starred).length +
    Object.keys(overrides.edits).length +
    Object.keys(overrides.groupTitles).length;

  return {
    items: mergedItems,
    itemMap: mergedItemMap,
    stats: mergedStats,
    localOverrideCount,
    setLocalWeakScore,
    setLocalStarred,
    setLocalItemEdit,
    setLocalGroupTitle,
    clearLocalWeakOverlay,
  };
}
