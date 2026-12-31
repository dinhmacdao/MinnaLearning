import { useCallback, useEffect, useState } from 'react';
import type { DomainType, GrammarSubType, OtherSubType } from '../types/study';

const SELECTION_LS_KEY = 'nihongo-study-selection-v1';

const VALID_DOMAINS: readonly DomainType[] = ['vocab', 'grammar', 'conjugation', 'other'];
const ALL_GRAMMAR_SUBTYPES: readonly GrammarSubType[] = ['grammar', 'phrase', 'special'];
const ALL_OTHER_SUBTYPES: readonly OtherSubType[] = [
  'greeting',
  'conjunction',
  'particle',
  'expression',
];

export interface StudySelectionState {
  activeTab: DomainType;
  selectedGroupsByDomain: Record<DomainType, string[]>;
  grammarSubTypes: GrammarSubType[];
  otherSubTypes: OtherSubType[];
}

const DEFAULT_SELECTION: StudySelectionState = {
  activeTab: 'vocab',
  selectedGroupsByDomain: {
    vocab: [],
    grammar: [],
    conjugation: [],
    other: [],
  },
  grammarSubTypes: [...ALL_GRAMMAR_SUBTYPES],
  otherSubTypes: [...ALL_OTHER_SUBTYPES],
};

function loadSelection(): StudySelectionState {
  if (typeof window === 'undefined') return DEFAULT_SELECTION;
  try {
    const raw = window.localStorage.getItem(SELECTION_LS_KEY);
    if (!raw) return DEFAULT_SELECTION;
    const parsed = JSON.parse(raw) as Partial<StudySelectionState>;

    const activeTab: DomainType =
      parsed.activeTab && VALID_DOMAINS.includes(parsed.activeTab)
        ? parsed.activeTab
        : 'vocab';

    const selectedGroupsByDomain: Record<DomainType, string[]> = {
      vocab: [],
      grammar: [],
      conjugation: [],
      other: [],
    };
    if (parsed.selectedGroupsByDomain && typeof parsed.selectedGroupsByDomain === 'object') {
      for (const domain of VALID_DOMAINS) {
        const arr = parsed.selectedGroupsByDomain[domain];
        if (Array.isArray(arr)) {
          selectedGroupsByDomain[domain] = arr.filter(
            (v): v is string => typeof v === 'string' && v.trim() !== '',
          );
        }
      }
    }

    const grammarSubTypes = Array.isArray(parsed.grammarSubTypes)
      ? parsed.grammarSubTypes.filter((v): v is GrammarSubType =>
          ALL_GRAMMAR_SUBTYPES.includes(v as GrammarSubType),
        )
      : [...ALL_GRAMMAR_SUBTYPES];

    const otherSubTypes = Array.isArray(parsed.otherSubTypes)
      ? parsed.otherSubTypes.filter((v): v is OtherSubType =>
          ALL_OTHER_SUBTYPES.includes(v as OtherSubType),
        )
      : [...ALL_OTHER_SUBTYPES];

    return {
      activeTab,
      selectedGroupsByDomain,
      grammarSubTypes,
      otherSubTypes,
    };
  } catch {
    return DEFAULT_SELECTION;
  }
}

function saveSelection(state: StudySelectionState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SELECTION_LS_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Persists selected domain tab, lesson chips, and subType filters across Quiz/Results
 * navigation and browser/app reloads so users never lose track of which lessons they studied.
 */
export function useStudySelection() {
  const [selection, setSelection] = useState<StudySelectionState>(() => loadSelection());

  useEffect(() => {
    saveSelection(selection);
  }, [selection]);

  const setActiveTab = useCallback((tab: DomainType) => {
    setSelection((prev) => (prev.activeTab === tab ? prev : { ...prev, activeTab: tab }));
  }, []);

  const toggleGroup = useCallback((domain: DomainType, group: string) => {
    setSelection((prev) => {
      const list = prev.selectedGroupsByDomain[domain];
      const nextList = list.includes(group)
        ? list.filter((g) => g !== group)
        : [...list, group];
      return {
        ...prev,
        selectedGroupsByDomain: {
          ...prev.selectedGroupsByDomain,
          [domain]: nextList,
        },
      };
    });
  }, []);

  const setDomainGroups = useCallback((domain: DomainType, groups: string[]) => {
    setSelection((prev) => ({
      ...prev,
      selectedGroupsByDomain: {
        ...prev.selectedGroupsByDomain,
        [domain]: groups,
      },
    }));
  }, []);

  const pruneInvalidGroups = useCallback((validByDomain: Record<DomainType, ReadonlySet<string>>) => {
    setSelection((prev) => {
      let changed = false;
      const nextMap: Record<DomainType, string[]> = { ...prev.selectedGroupsByDomain };
      for (const domain of VALID_DOMAINS) {
        // Don't prune while a domain hasn't loaded any groups yet (empty set)
        if (validByDomain[domain].size === 0) continue;
        const filtered = prev.selectedGroupsByDomain[domain].filter((g) =>
          validByDomain[domain].has(g),
        );
        if (filtered.length !== prev.selectedGroupsByDomain[domain].length) {
          nextMap[domain] = filtered;
          changed = true;
        }
      }
      return changed ? { ...prev, selectedGroupsByDomain: nextMap } : prev;
    });
  }, []);

  const toggleGrammarSubType = useCallback((st: GrammarSubType) => {
    setSelection((prev) => ({
      ...prev,
      grammarSubTypes: prev.grammarSubTypes.includes(st)
        ? prev.grammarSubTypes.filter((x) => x !== st)
        : [...prev.grammarSubTypes, st],
    }));
  }, []);

  const toggleOtherSubType = useCallback((st: OtherSubType) => {
    setSelection((prev) => ({
      ...prev,
      otherSubTypes: prev.otherSubTypes.includes(st)
        ? prev.otherSubTypes.filter((x) => x !== st)
        : [...prev.otherSubTypes, st],
    }));
  }, []);

  return {
    selection,
    setActiveTab,
    toggleGroup,
    setDomainGroups,
    pruneInvalidGroups,
    toggleGrammarSubType,
    toggleOtherSubType,
  };
}
