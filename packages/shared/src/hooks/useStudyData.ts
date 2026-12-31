import { useEffect, useMemo, useState } from 'react';
import { subscribeStudyItems } from '../services/firestoreService';
import type { DomainType, StudyItem } from '../types/study';

export interface StudyDataStats {
  total: number;
  weakTotal: number;
  starredTotal: number;
  byDomain: Record<DomainType, number>;
  weakByDomain: Record<DomainType, number>;
  starredByDomain: Record<DomainType, number>;
}

export interface UseStudyDataResult {
  items: StudyItem[];
  itemMap: ReadonlyMap<string, StudyItem>;
  existingIds: ReadonlySet<string>;
  loading: boolean;
  error: string | null;
  stats: StudyDataStats;
}

export function useStudyData(): UseStudyDataResult {
  const [items, setItems] = useState<StudyItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeStudyItems(
      (nextItems) => {
        setItems(nextItems);
        setError(null);
        setLoading(false);
      },
      (errMessage) => {
        setError(errMessage);
        setLoading(false);
      },
    );
    return unsubscribe;
  }, []);

  const itemMap = useMemo(() => {
    const map = new Map<string, StudyItem>();
    for (const item of items) {
      map.set(item.id, item);
    }
    return map;
  }, [items]);

  const existingIds = useMemo(() => new Set<string>(items.map((item) => item.id)), [items]);

  const stats = useMemo<StudyDataStats>(() => {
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

    for (const item of items) {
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
      total: items.length,
      weakTotal,
      starredTotal,
      byDomain,
      weakByDomain,
      starredByDomain,
    };
  }, [items]);

  return {
    items,
    itemMap,
    existingIds,
    loading,
    error,
    stats,
  };
}
