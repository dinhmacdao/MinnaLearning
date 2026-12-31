import { useEffect, useMemo, useState } from 'react';
import {
  DOMAIN_LABELS,
  getDirectionOptionsForDomain,
  MAX_QUESTIONS_LIMITS,
  type DomainType,
  type GrammarSubType,
  type OtherSubType,
  type QuizDirection,
  type QuizSettings,
  type StudyDataStats,
  type StudyItem,
  type StudySelectionState,
} from '@nihongo/shared';

interface MobileHomeScreenProps {
  items: StudyItem[];
  stats: StudyDataStats;
  loading: boolean;
  dataError: string | null;
  quizSettings: QuizSettings;
  selection: StudySelectionState;
  onSetActiveTab: (tab: DomainType) => void;
  onToggleGroup: (domain: DomainType, group: string) => void;
  onSetDomainGroups: (domain: DomainType, groups: string[]) => void;
  onPruneInvalidGroups: (validByDomain: Record<DomainType, ReadonlySet<string>>) => void;
  onToggleGrammarSubType: (st: GrammarSubType) => void;
  onToggleOtherSubType: (st: OtherSubType) => void;
  onChangeQuizSettings: (next: QuizSettings) => void;
  onStartQuiz: (
    sessionItems: StudyItem[],
    label: string,
    directionOverride?: QuizDirection,
  ) => void;
  onOpenReviewTab: (subTab: 'weak' | 'starred') => void;
  onInspectSelectedList: (domain: DomainType, group?: string) => void;
}

interface GroupSummary {
  group: string;
  groupTitle: string;
  items: StudyItem[];
  weakCount: number;
  starredCount: number;
}

const GRAMMAR_SUBTYPES: Array<{ value: GrammarSubType; label: string }> = [
  { value: 'grammar', label: 'Ngữ pháp' },
  { value: 'phrase', label: 'Mẫu câu' },
  { value: 'special', label: 'Từ đặc biệt' },
];

const OTHER_SUBTYPES: Array<{ value: OtherSubType; label: string }> = [
  { value: 'greeting', label: 'Chào hỏi' },
  { value: 'conjunction', label: 'Từ nối' },
  { value: 'particle', label: 'Trợ từ' },
  { value: 'expression', label: 'Khác' },
];

const ALL_DOMAINS: readonly DomainType[] = ['vocab', 'grammar', 'conjugation', 'other'];
const LIMIT_PRESETS = [20, 30, 50, 100] as const;

function groupByDomain(items: StudyItem[], domain: DomainType): GroupSummary[] {
  const map = new Map<string, GroupSummary>();
  for (const item of items) {
    if (item.domain !== domain) continue;
    const prev = map.get(item.group);
    if (prev) {
      prev.items.push(item);
      if (item.weakScore > 0) prev.weakCount += 1;
      if (item.starred) prev.starredCount += 1;
    } else {
      map.set(item.group, {
        group: item.group,
        groupTitle:
          item.groupTitle || (domain === 'conjugation' ? item.group : `Bài ${item.group}`),
        items: [item],
        weakCount: item.weakScore > 0 ? 1 : 0,
        starredCount: item.starred ? 1 : 0,
      });
    }
  }
  return Array.from(map.values());
}

export function MobileHomeScreen({
  items,
  stats,
  loading,
  dataError,
  quizSettings,
  selection,
  onSetActiveTab,
  onToggleGroup,
  onSetDomainGroups,
  onPruneInvalidGroups,
  onToggleGrammarSubType,
  onToggleOtherSubType,
  onChangeQuizSettings,
  onStartQuiz,
  onOpenReviewTab,
  onInspectSelectedList,
}: MobileHomeScreenProps) {
  const { activeTab, selectedGroupsByDomain, grammarSubTypes, otherSubTypes } = selection;
  const [maxQInput, setMaxQInput] = useState(String(quizSettings.maxQuestions));

  useEffect(() => {
    setMaxQInput(String(quizSettings.maxQuestions));
  }, [quizSettings.maxQuestions]);

  const groupsByDomain = useMemo<Record<DomainType, GroupSummary[]>>(
    () => ({
      vocab: groupByDomain(items, 'vocab'),
      grammar: groupByDomain(items, 'grammar'),
      conjugation: groupByDomain(items, 'conjugation'),
      other: groupByDomain(items, 'other'),
    }),
    [items],
  );

  useEffect(() => {
    if (loading) return;
    onPruneInvalidGroups({
      vocab: new Set(groupsByDomain.vocab.map((g) => g.group)),
      grammar: new Set(groupsByDomain.grammar.map((g) => g.group)),
      conjugation: new Set(groupsByDomain.conjugation.map((g) => g.group)),
      other: new Set(groupsByDomain.other.map((g) => g.group)),
    });
  }, [groupsByDomain, loading, onPruneInvalidGroups]);

  const currentGroups = groupsByDomain[activeTab];
  const currentSelected = selectedGroupsByDomain[activeTab];
  const selectedSet = useMemo(() => new Set(currentSelected), [currentSelected]);

  const selectedItems = useMemo(() => {
    const list: StudyItem[] = [];
    for (const grp of currentGroups) {
      if (!selectedSet.has(grp.group)) continue;
      for (const item of grp.items) {
        if (
          activeTab === 'grammar' &&
          !grammarSubTypes.includes(item.subType as GrammarSubType)
        ) {
          continue;
        }
        if (
          activeTab === 'other' &&
          !otherSubTypes.includes(item.subType as OtherSubType)
        ) {
          continue;
        }
        list.push(item);
      }
    }
    return list;
  }, [activeTab, currentGroups, grammarSubTypes, otherSubTypes, selectedSet]);

  const directionOptions = useMemo(
    () => getDirectionOptionsForDomain(activeTab),
    [activeTab],
  );

  const effectiveDirection: QuizDirection = useMemo(() => {
    if (directionOptions.some((o) => o.value === quizSettings.direction)) {
      return quizSettings.direction;
    }
    return 'prompt_to_meaning';
  }, [directionOptions, quizSettings.direction]);

  const effectivePlayCount =
    quizSettings.limitEnabled && selectedItems.length > quizSettings.maxQuestions
      ? quizSettings.maxQuestions
      : selectedItems.length;

  const buildSessionLabel = () => {
    const titles = currentGroups
      .filter((g) => selectedSet.has(g.group))
      .map((g) => (activeTab === 'conjugation' || activeTab === 'other' ? g.groupTitle : `Bài ${g.group}`));
    if (titles.length <= 2) return `${DOMAIN_LABELS[activeTab]}: ${titles.join(', ')}`;
    return `${DOMAIN_LABELS[activeTab]} (${titles.length} bài)`;
  };

  const handleMaxQChange = (raw: string) => {
    setMaxQInput(raw);
    const n = Number(raw);
    if (
      raw.trim() !== '' &&
      Number.isFinite(n) &&
      n >= MAX_QUESTIONS_LIMITS.min &&
      n <= MAX_QUESTIONS_LIMITS.max
    ) {
      onChangeQuizSettings({ ...quizSettings, maxQuestions: Math.round(n) });
    }
  };

  const handleMaxQBlur = () => {
    const n = Number(maxQInput);
    if (maxQInput.trim() === '' || !Number.isFinite(n)) {
      setMaxQInput(String(quizSettings.maxQuestions));
      return;
    }
    const clamped = Math.min(
      MAX_QUESTIONS_LIMITS.max,
      Math.max(MAX_QUESTIONS_LIMITS.min, Math.round(n)),
    );
    setMaxQInput(String(clamped));
    if (clamped !== quizSettings.maxQuestions) {
      onChangeQuizSettings({ ...quizSettings, maxQuestions: clamped });
    }
  };

  return (
    <div className="flex flex-col gap-3.5 pb-44">
      {dataError && (
        <div className="rounded-card border border-bad bg-[#3a2430] px-3.5 py-2.5 text-xs text-ink">
          {dataError}
        </div>
      )}

      {/* Quick Review Strip (Weak & Starred) */}
      {(stats.weakTotal > 0 || stats.starredTotal > 0) && (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onOpenReviewTab('weak')}
            className="flex items-center justify-between rounded-card border border-bad/45 bg-gradient-to-r from-[#2b1a24] to-panel px-3 py-2.5 text-left active:scale-[0.99]"
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-ink">🔥 Chưa thuộc</div>
              <div className="text-[11px] text-bad font-semibold">{stats.weakTotal} từ</div>
            </div>
            <span className="text-xs text-muted">→</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenReviewTab('starred')}
            className="flex items-center justify-between rounded-card border border-warn/45 bg-gradient-to-r from-[#2c2516] to-panel px-3 py-2.5 text-left active:scale-[0.99]"
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-ink">⭐ Đánh dấu</div>
              <div className="text-[11px] text-warn font-semibold">{stats.starredTotal} từ</div>
            </div>
            <span className="text-xs text-muted">→</span>
          </button>
        </div>
      )}

      {/* Domain Segmented Tabs */}
      <div className="grid grid-cols-4 gap-1 rounded-card border border-[#262f42] bg-panel p-1.5">
        {ALL_DOMAINS.map((tab) => {
          const active = activeTab === tab;
          const shortName =
            tab === 'vocab'
              ? 'Từ vựng'
              : tab === 'grammar'
                ? 'Ngữ pháp'
                : tab === 'conjugation'
                  ? 'Chia thì'
                  : 'Khác';
          return (
            <button
              key={tab}
              type="button"
              onClick={() => onSetActiveTab(tab)}
              className={`flex flex-col items-center justify-center rounded-lg px-1.5 py-2 text-[11px] font-semibold transition ${
                active
                  ? 'bg-[#1c3a6e] text-ink ring-1 ring-accent'
                  : 'text-muted active:bg-panel-2'
              }`}
            >
              <span>{shortName}</span>
              <span
                className={`mt-0.5 text-[10px] font-normal ${
                  active ? 'text-[#bcd3f8]' : 'text-muted/80'
                }`}
              >
                {stats.byDomain[tab]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Lesson / Group Chips Card */}
      <section className="rounded-card border border-[#262f42] bg-panel p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            {activeTab === 'conjugation'
              ? 'Chọn thể cần ôn'
              : activeTab === 'other'
                ? 'Chọn nhóm Khác'
                : 'Chọn bài học'}
          </h2>
          {currentGroups.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {currentSelected.length === 1 && (
                <button
                  type="button"
                  onClick={() => onInspectSelectedList(activeTab, currentSelected[0])}
                  className="rounded-md border border-accent/50 bg-accent/15 px-2.5 py-1 text-xs font-medium text-accent"
                >
                  📋 Xem từ
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onSetDomainGroups(
                    activeTab,
                    currentGroups.map((g) => g.group),
                  )
                }
                className="rounded-md border border-[#2e3a54] bg-panel-2 px-2.5 py-1 text-xs text-ink"
              >
                Tất cả
              </button>
              {currentSelected.length > 0 && (
                <button
                  type="button"
                  onClick={() => onSetDomainGroups(activeTab, [])}
                  className="rounded-md border border-[#2e3a54] px-2.5 py-1 text-xs text-muted"
                >
                  Bỏ chọn
                </button>
              )}
            </div>
          )}
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm text-muted">
            Đang đồng bộ dữ liệu từ Firebase…
          </div>
        ) : currentGroups.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#3a4763] bg-panel-2/40 p-5 text-center text-xs text-muted">
            Chưa có dữ liệu cho mục <strong className="text-ink">{DOMAIN_LABELS[activeTab]}</strong>.
            Hãy import file <code className="text-ink">.md</code> trên bản Web PC để đồng bộ xuống
            điện thoại.
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {currentGroups.map((grp) => {
              const selected = selectedSet.has(grp.group);
              const label =
                activeTab === 'conjugation' || activeTab === 'other'
                  ? grp.groupTitle
                  : /^\d+$/.test(grp.group)
                    ? `Bài ${grp.group}`
                    : grp.groupTitle;

              return (
                <button
                  key={grp.group}
                  type="button"
                  onClick={() => onToggleGroup(activeTab, grp.group)}
                  className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition active:scale-[0.97] ${
                    selected
                      ? 'border-accent bg-[#1c3a6e] text-ink'
                      : 'border-[#2e3a54] bg-panel-2 text-ink'
                  }`}
                >
                  <span>{label}</span>
                  <span className={`text-xs ${selected ? 'text-[#bcd3f8]' : 'text-muted'}`}>
                    {grp.items.length}
                  </span>
                  {grp.weakCount > 0 && (
                    <span className="rounded-full bg-bad/25 px-1.5 py-0.5 text-[10px] font-semibold text-bad">
                      {grp.weakCount}
                    </span>
                  )}
                  {grp.starredCount > 0 && (
                    <span className="text-[11px] text-warn">★{grp.starredCount}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Grammar subType filter pills */}
        {activeTab === 'grammar' && currentGroups.length > 0 && (
          <div className="mt-4 border-t border-[#262f42] pt-3">
            <div className="mb-2 text-xs text-muted">Lọc loại kiến thức:</div>
            <div className="flex flex-wrap gap-2">
              {GRAMMAR_SUBTYPES.map((opt) => {
                const active = grammarSubTypes.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onToggleGrammarSubType(opt.value)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'border-accent bg-accent/20 text-ink'
                        : 'border-[#2e3a54] bg-panel-2 text-muted'
                    }`}
                  >
                    {active ? '✓ ' : ''}
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Other subType filter pills */}
        {activeTab === 'other' && currentGroups.length > 0 && (
          <div className="mt-4 border-t border-[#262f42] pt-3">
            <div className="mb-2 text-xs text-muted">Lọc loại kiến thức:</div>
            <div className="flex flex-wrap gap-2">
              {OTHER_SUBTYPES.map((opt) => {
                const active = otherSubTypes.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onToggleOtherSubType(opt.value)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'border-accent bg-accent/20 text-ink'
                        : 'border-[#2e3a54] bg-panel-2 text-muted'
                    }`}
                  >
                    {active ? '✓ ' : ''}
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Quick Quiz Options + Session Limit Toggle */}
      <section className="rounded-card border border-[#262f42] bg-panel p-4">
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted">Hiển thị</span>
            <div className="inline-flex rounded-lg border border-[#2e3a54] bg-panel-2 p-0.5">
              <button
                type="button"
                onClick={() =>
                  onChangeQuizSettings({ ...quizSettings, displayMode: 'kana_kanji' })
                }
                className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                  quizSettings.displayMode === 'kana_kanji'
                    ? 'bg-accent text-white'
                    : 'text-muted'
                }`}
              >
                Kana + Kanji
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeQuizSettings({ ...quizSettings, displayMode: 'romaji' })
                }
                className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                  quizSettings.displayMode === 'romaji'
                    ? 'bg-accent text-white'
                    : 'text-muted'
                }`}
              >
                Romaji
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <label htmlFor="m-direction" className="shrink-0 text-xs font-medium text-muted">
              Chiều hỏi
            </label>
            <select
              id="m-direction"
              value={effectiveDirection}
              onChange={(e) =>
                onChangeQuizSettings({
                  ...quizSettings,
                  direction: e.target.value as QuizDirection,
                })
              }
              className="w-full max-w-[230px] rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-xs text-ink outline-none focus:border-accent"
            >
              {directionOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Session Question Limit Toggle */}
          <div className="border-t border-[#262f42] pt-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-ink">Giới hạn số từ mỗi phiên</div>
                <div className="text-[11px] text-muted">
                  Bốc ngẫu nhiên tối đa N từ từ các bài đã chọn
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={quizSettings.limitEnabled}
                onClick={() =>
                  onChangeQuizSettings({
                    ...quizSettings,
                    limitEnabled: !quizSettings.limitEnabled,
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                  quizSettings.limitEnabled ? 'bg-accent' : 'bg-[#2e3a54]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                    quizSettings.limitEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {quizSettings.limitEnabled && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {LIMIT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      onChangeQuizSettings({ ...quizSettings, maxQuestions: preset })
                    }
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                      quizSettings.maxQuestions === preset
                        ? 'border-accent bg-[#1c3a6e] text-ink'
                        : 'border-[#2e3a54] bg-panel-2 text-muted'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
                <input
                  type="number"
                  inputMode="numeric"
                  min={MAX_QUESTIONS_LIMITS.min}
                  max={MAX_QUESTIONS_LIMITS.max}
                  value={maxQInput}
                  onChange={(e) => handleMaxQChange(e.target.value)}
                  onBlur={handleMaxQBlur}
                  aria-label="Số từ tối đa mỗi phiên"
                  className="w-20 rounded-md border border-[#2e3a54] bg-panel-2 px-2.5 py-1 text-center text-xs text-ink outline-none focus:border-accent"
                />
                <span className="text-xs text-muted">từ</span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Fixed CTA positioned cleanly above Bottom Nav + safe-area */}
      <div
        className="pointer-events-none fixed inset-x-0 z-20 mx-auto max-w-lg px-4"
        style={{ bottom: 'calc(66px + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="pointer-events-auto rounded-2xl bg-bg/95 p-1.5 shadow-xl shadow-black/50 backdrop-blur">
          <button
            type="button"
            disabled={selectedItems.length === 0}
            onClick={() => onStartQuiz(selectedItems, buildSessionLabel(), effectiveDirection)}
            className="w-full rounded-xl bg-accent px-5 py-3.5 text-base font-semibold text-white transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {quizSettings.limitEnabled && selectedItems.length > quizSettings.maxQuestions
              ? `▶ Trắc nghiệm A/B/C/D (${effectivePlayCount} / ${selectedItems.length} mục)`
              : `▶ Trắc nghiệm A/B/C/D (${selectedItems.length} mục)`}
          </button>
        </div>
      </div>
    </div>
  );
}
