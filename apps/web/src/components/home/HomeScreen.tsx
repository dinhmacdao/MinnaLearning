import { useEffect, useMemo, useState } from 'react';
import {
  DOMAIN_LABELS,
  getDirectionOptionsForDomain,
  MAX_QUESTIONS_LIMITS,
  WRONG_DELAY_LIMITS,
  type DomainType,
  type FallingSettings,
  type GrammarSubType,
  type OtherSubType,
  type QuizDirection,
  type QuizSettings,
  type StudyDataStats,
  type StudyItem,
  type StudySelectionState,
} from '@nihongo/shared';
import { FALLING_SETTINGS_LIMITS } from '../../engine/fallingEngine';

interface HomeScreenProps {
  items: StudyItem[];
  stats: StudyDataStats;
  loading: boolean;
  dataError: string | null;
  quizSettings: QuizSettings;
  fallingSettings: FallingSettings;
  selection: StudySelectionState;
  onSetActiveTab: (tab: DomainType) => void;
  onToggleGroup: (domain: DomainType, group: string) => void;
  onSetDomainGroups: (domain: DomainType, groups: string[]) => void;
  onPruneInvalidGroups: (validByDomain: Record<DomainType, ReadonlySet<string>>) => void;
  onToggleGrammarSubType: (st: GrammarSubType) => void;
  onToggleOtherSubType: (st: OtherSubType) => void;
  onChangeQuizSettings: (next: QuizSettings) => void;
  onChangeFallingSettings: (next: FallingSettings) => void;
  onStartQuiz: (
    sessionItems: StudyItem[],
    label: string,
    directionOverride?: QuizDirection,
  ) => void;
  onStartFalling: (sessionItems: StudyItem[], label: string) => void;
  onOpenData: () => void;
  onInspectList: (domain: DomainType, group?: string) => void;
}

type WeakFilter = 'all' | DomainType;

interface GroupSummary {
  group: string;
  groupTitle: string;
  items: StudyItem[];
  weakCount: number;
  starredCount: number;
}

const GRAMMAR_SUBTYPE_OPTIONS: Array<{ value: GrammarSubType; label: string }> = [
  { value: 'grammar', label: 'Ngữ pháp' },
  { value: 'phrase', label: 'Mẫu câu' },
  { value: 'special', label: 'Từ đặc biệt' },
];

const OTHER_SUBTYPE_OPTIONS: Array<{ value: OtherSubType; label: string }> = [
  { value: 'greeting', label: 'Chào hỏi & Giao tiếp' },
  { value: 'conjunction', label: 'Liên từ / Từ nối' },
  { value: 'particle', label: 'Trợ từ' },
  { value: 'expression', label: 'Biểu cảm / Khác' },
];

const ALL_DOMAINS: readonly DomainType[] = ['vocab', 'grammar', 'conjugation', 'other'];
const LIMIT_PRESETS = [20, 30, 50, 100] as const;

function groupItemsByLesson(items: StudyItem[], domain: DomainType): GroupSummary[] {
  const map = new Map<string, GroupSummary>();
  for (const item of items) {
    if (item.domain !== domain) continue;
    const existing = map.get(item.group);
    if (existing) {
      existing.items.push(item);
      if (item.weakScore > 0) existing.weakCount += 1;
      if (item.starred) existing.starredCount += 1;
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

export function HomeScreen({
  items,
  stats,
  loading,
  dataError,
  quizSettings,
  fallingSettings,
  selection,
  onSetActiveTab,
  onToggleGroup,
  onSetDomainGroups,
  onPruneInvalidGroups,
  onToggleGrammarSubType,
  onToggleOtherSubType,
  onChangeQuizSettings,
  onChangeFallingSettings,
  onStartQuiz,
  onStartFalling,
  onOpenData,
  onInspectList,
}: HomeScreenProps) {
  const { activeTab, selectedGroupsByDomain, grammarSubTypes, otherSubTypes } = selection;
  const [weakFilter, setWeakFilter] = useState<WeakFilter>('all');
  const [starredFilter, setStarredFilter] = useState<WeakFilter>('all');
  const [delayInput, setDelayInput] = useState<string>(String(quizSettings.wrongDelayMs));
  const [maxQInput, setMaxQInput] = useState<string>(String(quizSettings.maxQuestions));
  const [fallingInputs, setFallingInputs] = useState({
    spawnInterval: String(fallingSettings.spawnInterval),
    fallSpeed: String(fallingSettings.fallSpeed),
    bottomDwell: String(fallingSettings.bottomDwell),
  });

  useEffect(() => {
    setDelayInput(String(quizSettings.wrongDelayMs));
  }, [quizSettings.wrongDelayMs]);

  useEffect(() => {
    setMaxQInput(String(quizSettings.maxQuestions));
  }, [quizSettings.maxQuestions]);

  useEffect(() => {
    setFallingInputs({
      spawnInterval: String(fallingSettings.spawnInterval),
      fallSpeed: String(fallingSettings.fallSpeed),
      bottomDwell: String(fallingSettings.bottomDwell),
    });
  }, [fallingSettings.spawnInterval, fallingSettings.fallSpeed, fallingSettings.bottomDwell]);

  const groupsByDomain = useMemo<Record<DomainType, GroupSummary[]>>(
    () => ({
      vocab: groupItemsByLesson(items, 'vocab'),
      grammar: groupItemsByLesson(items, 'grammar'),
      conjugation: groupItemsByLesson(items, 'conjugation'),
      other: groupItemsByLesson(items, 'other'),
    }),
    [items],
  );

  // Clean up selected groups if data changed (e.g. deleted from Data Manager)
  useEffect(() => {
    if (loading) return;
    onPruneInvalidGroups({
      vocab: new Set(groupsByDomain.vocab.map((g) => g.group)),
      grammar: new Set(groupsByDomain.grammar.map((g) => g.group)),
      conjugation: new Set(groupsByDomain.conjugation.map((g) => g.group)),
      other: new Set(groupsByDomain.other.map((g) => g.group)),
    });
  }, [groupsByDomain, loading, onPruneInvalidGroups]);

  // Weak & Starred items filtered by quick chips
  const filteredWeakItems = useMemo(() => {
    return items.filter(
      (item) =>
        item.weakScore > 0 && (weakFilter === 'all' || item.domain === weakFilter),
    );
  }, [items, weakFilter]);

  const filteredStarredItems = useMemo(() => {
    return items.filter(
      (item) =>
        Boolean(item.starred) &&
        (starredFilter === 'all' || item.domain === starredFilter),
    );
  }, [items, starredFilter]);

  const currentGroups = groupsByDomain[activeTab];
  const currentSelectedGroups = selectedGroupsByDomain[activeTab];
  const selectedGroupSet = useMemo(
    () => new Set(currentSelectedGroups),
    [currentSelectedGroups],
  );

  const selectedItems = useMemo(() => {
    const out: StudyItem[] = [];
    for (const grp of currentGroups) {
      if (!selectedGroupSet.has(grp.group)) continue;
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
        out.push(item);
      }
    }
    return out;
  }, [currentGroups, selectedGroupSet, activeTab, grammarSubTypes, otherSubTypes]);

  const directionOptions = useMemo(
    () => getDirectionOptionsForDomain(activeTab),
    [activeTab],
  );

  // Ensure selected direction is valid for activeTab
  const effectiveDirection: QuizDirection = useMemo(() => {
    if (directionOptions.some((opt) => opt.value === quizSettings.direction)) {
      return quizSettings.direction;
    }
    return 'prompt_to_meaning';
  }, [directionOptions, quizSettings.direction]);

  const toggleGroup = (group: string) => onToggleGroup(activeTab, group);
  const selectAllGroups = () =>
    onSetDomainGroups(
      activeTab,
      currentGroups.map((g) => g.group),
    );
  const clearSelectedGroups = () => onSetDomainGroups(activeTab, []);

  const handleMaxQChange = (raw: string) => {
    setMaxQInput(raw);
    const num = Number(raw);
    if (
      raw.trim() !== '' &&
      Number.isFinite(num) &&
      num >= MAX_QUESTIONS_LIMITS.min &&
      num <= MAX_QUESTIONS_LIMITS.max
    ) {
      onChangeQuizSettings({ ...quizSettings, maxQuestions: Math.round(num) });
    }
  };

  const handleMaxQBlur = () => {
    const num = Number(maxQInput);
    if (maxQInput.trim() === '' || !Number.isFinite(num)) {
      setMaxQInput(String(quizSettings.maxQuestions));
      return;
    }
    const clamped = Math.min(
      MAX_QUESTIONS_LIMITS.max,
      Math.max(MAX_QUESTIONS_LIMITS.min, Math.round(num)),
    );
    setMaxQInput(String(clamped));
    if (clamped !== quizSettings.maxQuestions) {
      onChangeQuizSettings({ ...quizSettings, maxQuestions: clamped });
    }
  };

  const handleDelayChange = (raw: string) => {
    setDelayInput(raw);
    const num = Number(raw);
    if (
      Number.isFinite(num) &&
      num >= WRONG_DELAY_LIMITS.min &&
      num <= WRONG_DELAY_LIMITS.max
    ) {
      onChangeQuizSettings({ ...quizSettings, wrongDelayMs: Math.round(num) });
    }
  };

  const handleDelayBlur = () => {
    const num = Number(delayInput);
    if (
      !Number.isFinite(num) ||
      num < WRONG_DELAY_LIMITS.min ||
      num > WRONG_DELAY_LIMITS.max
    ) {
      setDelayInput(String(quizSettings.wrongDelayMs));
    }
  };

  const handleFallingInputChange = (
    field: 'spawnInterval' | 'fallSpeed' | 'bottomDwell',
    raw: string,
  ) => {
    setFallingInputs((prev) => ({ ...prev, [field]: raw }));
    const num = Number(raw);
    const limits = FALLING_SETTINGS_LIMITS[field];
    if (raw.trim() !== '' && Number.isFinite(num) && num >= limits.min && num <= limits.max) {
      onChangeFallingSettings({ ...fallingSettings, [field]: Math.round(num) });
    }
  };

  const handleFallingInputBlur = (field: 'spawnInterval' | 'fallSpeed' | 'bottomDwell') => {
    const raw = fallingInputs[field];
    const num = Number(raw);
    const limits = FALLING_SETTINGS_LIMITS[field];
    if (raw.trim() === '' || !Number.isFinite(num)) {
      setFallingInputs((prev) => ({ ...prev, [field]: String(fallingSettings[field]) }));
      return;
    }
    const clamped = Math.min(limits.max, Math.max(limits.min, Math.round(num)));
    setFallingInputs((prev) => ({ ...prev, [field]: String(clamped) }));
    if (clamped !== fallingSettings[field]) {
      onChangeFallingSettings({ ...fallingSettings, [field]: clamped });
    }
  };

  const buildSessionLabel = (): string => {
    const chosenTitles = currentGroups
      .filter((g) => selectedGroupSet.has(g.group))
      .map((g) => (activeTab === 'conjugation' ? g.groupTitle : `Bài ${g.group}`));
    if (chosenTitles.length <= 3) {
      return `${DOMAIN_LABELS[activeTab]}: ${chosenTitles.join(', ')}`;
    }
    return `${DOMAIN_LABELS[activeTab]} (${chosenTitles.length} bài)`;
  };

  const weakChipCounts: Record<WeakFilter, number> = {
    all: stats.weakTotal,
    vocab: stats.weakByDomain.vocab,
    grammar: stats.weakByDomain.grammar,
    conjugation: stats.weakByDomain.conjugation,
    other: stats.weakByDomain.other,
  };

  const starredChipCounts: Record<WeakFilter, number> = {
    all: stats.starredTotal,
    vocab: stats.starredByDomain.vocab,
    grammar: stats.starredByDomain.grammar,
    conjugation: stats.starredByDomain.conjugation,
    other: stats.starredByDomain.other,
  };

  const effectivePlayCount =
    quizSettings.limitEnabled && selectedItems.length > quizSettings.maxQuestions
      ? quizSettings.maxQuestions
      : selectedItems.length;

  return (
    <div className="space-y-5">
      {dataError && (
        <div className="rounded-card border border-bad bg-[#3a2430] px-4 py-3 text-sm text-ink">
          {dataError}
        </div>
      )}

      {/* Prominent Weak Items Banner */}
      <section className="rounded-card border border-bad/45 bg-gradient-to-r from-[#2b1a24] via-panel to-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg" aria-hidden="true">
                🔥
              </span>
              <h2 className="text-base font-semibold text-ink">
                Ôn từ chưa thuộc ({stats.weakTotal} từ)
              </h2>
            </div>
            <p className="mt-1 text-xs text-muted">
              Các từ trả lời sai sẽ tự động vào sổ này (weakScore 1–3) và giảm dần khi bạn trả lời
              đúng.
            </p>
          </div>

          <button
            type="button"
            disabled={filteredWeakItems.length === 0}
            onClick={() => {
              const scopeName =
                weakFilter === 'all' ? 'Tất cả' : DOMAIN_LABELS[weakFilter];
              onStartQuiz(
                filteredWeakItems,
                `🔥 Ôn từ chưa thuộc (${scopeName})`,
                weakFilter === 'all' ? 'prompt_to_meaning' : effectiveDirection,
              );
            }}
            className="rounded-lg bg-bad px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
          >
            ▶ Ôn ngay ({filteredWeakItems.length} từ)
          </button>
        </div>

        {/* Weak quick filter chips */}
        <div className="mt-3.5 flex flex-wrap gap-2">
          {(['all', 'vocab', 'grammar', 'conjugation', 'other'] as const).map((filterKey) => {
            const active = weakFilter === filterKey;
            const label = filterKey === 'all' ? 'Tất cả' : DOMAIN_LABELS[filterKey];
            const count = weakChipCounts[filterKey];
            return (
              <button
                key={filterKey}
                type="button"
                onClick={() => setWeakFilter(filterKey)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                  active
                    ? 'border-bad bg-bad/20 text-ink'
                    : 'border-[#2e3a54] bg-panel-2 text-muted hover:border-bad/70 hover:text-ink'
                }`}
              >
                <span>{label}</span>
                <span className={count > 0 ? 'font-semibold text-bad' : 'opacity-60'}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Starred Bookmarks Banner */}
      <section className="rounded-card border border-warn/40 bg-gradient-to-r from-[#2c2516] via-panel to-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg" aria-hidden="true">
                ⭐
              </span>
              <h2 className="text-base font-semibold text-ink">
                Từ đã đánh dấu xem lại ({stats.starredTotal} từ)
              </h2>
            </div>
            <p className="mt-1 text-xs text-muted">
              Nhấn nút <strong>☆ Lưu</strong> (hoặc phím <code className="text-ink">S</code>) trong
              lúc làm trắc nghiệm để gom các từ cần ôn kỹ vào đây.
            </p>
          </div>

          <button
            type="button"
            disabled={filteredStarredItems.length === 0}
            onClick={() => {
              const scopeName =
                starredFilter === 'all' ? 'Tất cả' : DOMAIN_LABELS[starredFilter];
              onStartQuiz(
                filteredStarredItems,
                `⭐ Ôn từ đánh dấu (${scopeName})`,
                starredFilter === 'all' ? 'prompt_to_meaning' : effectiveDirection,
              );
            }}
            className="rounded-lg bg-warn px-4 py-2.5 text-sm font-semibold text-[#10141c] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
          >
            ▶ Ôn từ đánh dấu ({filteredStarredItems.length} từ)
          </button>
        </div>

        <div className="mt-3.5 flex flex-wrap gap-2">
          {(['all', 'vocab', 'grammar', 'conjugation', 'other'] as const).map((filterKey) => {
            const active = starredFilter === filterKey;
            const label = filterKey === 'all' ? 'Tất cả' : DOMAIN_LABELS[filterKey];
            const count = starredChipCounts[filterKey];
            return (
              <button
                key={filterKey}
                type="button"
                onClick={() => setStarredFilter(filterKey)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                  active
                    ? 'border-warn bg-warn/20 text-ink'
                    : 'border-[#2e3a54] bg-panel-2 text-muted hover:border-warn/70 hover:text-ink'
                }`}
              >
                <span>{label}</span>
                <span className={count > 0 ? 'font-semibold text-warn' : 'opacity-60'}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main 3-Tab Panel */}
      <section className="rounded-card border border-[#262f42] bg-panel p-5">
        {/* Tabs header */}
        <div className="mb-4 flex flex-wrap gap-2 border-b border-[#262f42] pb-3.5">
          {ALL_DOMAINS.map((tab) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => onSetActiveTab(tab)}
                className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition ${
                  active
                    ? 'border-accent bg-[#1c3a6e] text-ink'
                    : 'border-[#2e3a54] bg-panel-2 text-muted hover:border-accent hover:text-ink'
                }`}
              >
                <span>{DOMAIN_LABELS[tab]}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-xs ${
                    active ? 'bg-accent/25 text-[#bcd3f8]' : 'bg-bg/70 text-muted'
                  }`}
                >
                  {stats.byDomain[tab]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Lesson / Group selector */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
            {activeTab === 'conjugation'
              ? 'Chọn thể cần luyện tập'
              : activeTab === 'other'
                ? 'Chọn chủ đề / nhóm (có thể chọn nhiều)'
                : 'Chọn bài học (có thể chọn nhiều bài)'}
          </h3>
          {currentGroups.length > 0 && (
            <div className="flex items-center gap-2">
              {currentSelectedGroups.length === 1 && (
                <button
                  type="button"
                  onClick={() => onInspectList(activeTab, currentSelectedGroups[0])}
                  className="rounded-md border border-accent/50 bg-accent/15 px-2.5 py-1 text-xs font-medium text-accent transition hover:border-accent"
                >
                  📋 Xem / Sửa list này
                </button>
              )}
              <button
                type="button"
                onClick={selectAllGroups}
                className="rounded-md border border-[#2e3a54] bg-panel-2 px-2.5 py-1 text-xs text-ink transition hover:border-accent"
              >
                Chọn tất cả
              </button>
              {currentSelectedGroups.length > 0 && (
                <button
                  type="button"
                  onClick={clearSelectedGroups}
                  className="rounded-md border border-[#2e3a54] bg-transparent px-2.5 py-1 text-xs text-muted transition hover:border-ink hover:text-ink"
                >
                  Bỏ chọn
                </button>
              )}
            </div>
          )}
        </div>

        {loading ? (
          <div className="py-8 text-center text-sm text-muted">
            Đang tải danh sách bài học từ Firestore…
          </div>
        ) : currentGroups.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#3a4763] bg-panel-2/40 p-6 text-center">
            <p className="text-sm text-muted">
              Chưa có dữ liệu cho mục{' '}
              <strong className="text-ink">{DOMAIN_LABELS[activeTab]}</strong>.
            </p>
            <button
              type="button"
              onClick={onOpenData}
              className="mt-3 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110"
            >
              Mở Quản lý Data để Import .md
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {currentGroups.map((grp) => {
                const selected = selectedGroupSet.has(grp.group);
                const chipMainLabel =
                  activeTab === 'conjugation' || activeTab === 'other'
                    ? grp.groupTitle
                    : /^\d+$/.test(grp.group)
                      ? `Bài ${grp.group}`
                      : grp.groupTitle;

                return (
                  <button
                    key={grp.group}
                    type="button"
                    title={grp.groupTitle}
                    onClick={() => toggleGroup(grp.group)}
                    className={`inline-flex select-none items-center gap-2 rounded-full border px-3.5 py-2 text-sm transition ${
                      selected
                        ? 'border-accent bg-[#1c3a6e] text-ink'
                        : 'border-[#2e3a54] bg-panel-2 text-ink hover:border-accent'
                    }`}
                  >
                    <span className="font-medium">{chipMainLabel}</span>
                    <span className={`text-xs ${selected ? 'text-[#bcd3f8]' : 'text-muted'}`}>
                      {grp.items.length} từ
                    </span>
                    {grp.weakCount > 0 && (
                      <span
                        title={`${grp.weakCount} từ chưa thuộc`}
                        className="rounded-full bg-bad/25 px-1.5 py-0.5 text-[11px] font-semibold text-bad"
                      >
                        {grp.weakCount}
                      </span>
                    )}
                    {grp.starredCount > 0 && (
                      <span
                        title={`${grp.starredCount} từ đánh dấu sao`}
                        className="text-[11px] font-semibold text-warn"
                      >
                        ★{grp.starredCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Grammar subType filter checkboxes (Tab 2 only) */}
            {activeTab === 'grammar' && (
              <div className="mt-4 rounded-lg border border-[#2e3a54] bg-panel-2/60 px-4 py-3">
                <div className="mb-2 text-xs font-medium text-muted">
                  Lọc loại kiến thức muốn ôn:
                </div>
                <div className="flex flex-wrap gap-4">
                  {GRAMMAR_SUBTYPE_OPTIONS.map((opt) => {
                    const checked = grammarSubTypes.includes(opt.value);
                    return (
                      <label
                        key={opt.value}
                        className="inline-flex cursor-pointer select-none items-center gap-2 text-sm text-ink"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleGrammarSubType(opt.value)}
                          className="h-4 w-4 accent-accent"
                        />
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Other subType filter checkboxes (Tab 4 only) */}
            {activeTab === 'other' && (
              <div className="mt-4 rounded-lg border border-[#2e3a54] bg-panel-2/60 px-4 py-3">
                <div className="mb-2 text-xs font-medium text-muted">
                  Lọc loại kiến thức mục Khác:
                </div>
                <div className="flex flex-wrap gap-4">
                  {OTHER_SUBTYPE_OPTIONS.map((opt) => {
                    const checked = otherSubTypes.includes(opt.value);
                    return (
                      <label
                        key={opt.value}
                        className="inline-flex cursor-pointer select-none items-center gap-2 text-sm text-ink"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleOtherSubType(opt.value)}
                          className="h-4 w-4 accent-accent"
                        />
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <p className="mt-4 text-sm text-muted">
              Đã chọn <strong className="text-ink">{currentSelectedGroups.length}</strong>{' '}
              {activeTab === 'conjugation' ? 'thể' : 'bài'} —{' '}
              <strong className="text-ink">{selectedItems.length}</strong> mục sẵn sàng luyện tập.
            </p>
          </>
        )}
      </section>

      {/* Quiz Settings Panel */}
      <section className="rounded-card border border-[#262f42] bg-panel p-5">
        <h2 className="mb-3.5 text-xs font-semibold uppercase tracking-wider text-muted">
          Cài đặt Trắc nghiệm A/B/C/D (tự lưu trên trình duyệt)
        </h2>

        <div className="grid gap-4 md:grid-cols-3">
          {/* Display Mode Toggle */}
          <div>
            <div className="mb-1.5 text-xs font-medium text-muted">Chế độ hiển thị</div>
            <div className="inline-flex w-full rounded-lg border border-[#2e3a54] bg-panel-2 p-1">
              <button
                type="button"
                onClick={() =>
                  onChangeQuizSettings({ ...quizSettings, displayMode: 'kana_kanji' })
                }
                className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  quizSettings.displayMode === 'kana_kanji'
                    ? 'bg-accent text-white'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Kana + Kanji
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeQuizSettings({ ...quizSettings, displayMode: 'romaji' })
                }
                className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  quizSettings.displayMode === 'romaji'
                    ? 'bg-accent text-white'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Romaji
              </button>
            </div>
          </div>

          {/* Question Direction */}
          <div>
            <label
              htmlFor="quiz-direction"
              className="mb-1.5 block text-xs font-medium text-muted"
            >
              Chiều hỏi ({DOMAIN_LABELS[activeTab]})
            </label>
            <select
              id="quiz-direction"
              value={effectiveDirection}
              onChange={(e) =>
                onChangeQuizSettings({
                  ...quizSettings,
                  direction: e.target.value as QuizDirection,
                })
              }
              className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
            >
              {directionOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Wrong delay */}
          <div>
            <label
              htmlFor="quiz-wrong-delay"
              className="mb-1.5 block text-xs font-medium text-muted"
            >
              Thời gian xem đáp án &amp; ghi chú (ms)
            </label>
            <input
              id="quiz-wrong-delay"
              type="number"
              min={WRONG_DELAY_LIMITS.min}
              max={WRONG_DELAY_LIMITS.max}
              step={100}
              value={delayInput}
              onChange={(e) => handleDelayChange(e.target.value)}
              onBlur={handleDelayBlur}
              className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
            />
          </div>
        </div>

        {/* Session Limit Toggle */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#262f42] pt-4">
          <label className="inline-flex cursor-pointer select-none items-center gap-2.5 text-sm text-ink">
            <input
              type="checkbox"
              checked={quizSettings.limitEnabled}
              onChange={(e) =>
                onChangeQuizSettings({ ...quizSettings, limitEnabled: e.target.checked })
              }
              className="h-4 w-4 accent-accent"
            />
            <span>
              Giới hạn số từ mỗi phiên{' '}
              <span className="text-xs text-muted">
                (bốc ngẫu nhiên tối đa N từ từ các bài đã chọn)
              </span>
            </span>
          </label>

          {quizSettings.limitEnabled && (
            <div className="flex flex-wrap items-center gap-2">
              {LIMIT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() =>
                    onChangeQuizSettings({ ...quizSettings, maxQuestions: preset })
                  }
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                    quizSettings.maxQuestions === preset
                      ? 'border-accent bg-[#1c3a6e] text-ink'
                      : 'border-[#2e3a54] bg-panel-2 text-muted hover:border-accent'
                  }`}
                >
                  {preset}
                </button>
              ))}
              <input
                type="number"
                min={MAX_QUESTIONS_LIMITS.min}
                max={MAX_QUESTIONS_LIMITS.max}
                value={maxQInput}
                onChange={(e) => handleMaxQChange(e.target.value)}
                onBlur={handleMaxQBlur}
                aria-label="Số từ tối đa mỗi phiên"
                className="w-20 rounded-md border border-[#2e3a54] bg-panel-2 px-2.5 py-1 text-center text-sm text-ink outline-none focus:border-accent"
              />
              <span className="text-xs text-muted">từ</span>
            </div>
          )}
        </div>
      </section>

      {/* Falling Settings Panel (Vocab tab only) */}
      {activeTab === 'vocab' && (
        <section className="rounded-card border border-[#262f42] bg-panel p-5">
          <h2 className="mb-3.5 text-xs font-semibold uppercase tracking-wider text-muted">
            Cài đặt Rơi từ PC (tự lưu trên trình duyệt)
          </h2>

          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <label
                htmlFor="falling-interval"
                className="mb-1.5 block text-xs font-medium text-muted"
              >
                Khoảng cách sinh từ (ms)
              </label>
              <input
                id="falling-interval"
                type="number"
                min={FALLING_SETTINGS_LIMITS.spawnInterval.min}
                max={FALLING_SETTINGS_LIMITS.spawnInterval.max}
                step={100}
                value={fallingInputs.spawnInterval}
                onChange={(e) => handleFallingInputChange('spawnInterval', e.target.value)}
                onBlur={() => handleFallingInputBlur('spawnInterval')}
                className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
              />
            </div>

            <div>
              <label
                htmlFor="falling-speed"
                className="mb-1.5 block text-xs font-medium text-muted"
              >
                Tốc độ rơi (px/giây)
              </label>
              <input
                id="falling-speed"
                type="number"
                min={FALLING_SETTINGS_LIMITS.fallSpeed.min}
                max={FALLING_SETTINGS_LIMITS.fallSpeed.max}
                step={5}
                value={fallingInputs.fallSpeed}
                onChange={(e) => handleFallingInputChange('fallSpeed', e.target.value)}
                onBlur={() => handleFallingInputBlur('fallSpeed')}
                className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
              />
            </div>

            <div>
              <label
                htmlFor="falling-dwell"
                className="mb-1.5 block text-xs font-medium text-muted"
              >
                Thời gian ở đáy (ms)
              </label>
              <input
                id="falling-dwell"
                type="number"
                min={FALLING_SETTINGS_LIMITS.bottomDwell.min}
                max={FALLING_SETTINGS_LIMITS.bottomDwell.max}
                step={100}
                value={fallingInputs.bottomDwell}
                onChange={(e) => handleFallingInputChange('bottomDwell', e.target.value)}
                onBlur={() => handleFallingInputBlur('bottomDwell')}
                className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
              />
            </div>
          </div>
        </section>
      )}

      {/* Action Buttons */}
      <div className={`grid gap-3 ${activeTab === 'vocab' ? 'sm:grid-cols-2' : 'grid-cols-1'}`}>
        <button
          type="button"
          disabled={selectedItems.length === 0}
          onClick={() => onStartQuiz(selectedItems, buildSessionLabel(), effectiveDirection)}
          className="rounded-lg bg-accent px-5 py-3.5 text-base font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {quizSettings.limitEnabled && selectedItems.length > quizSettings.maxQuestions
            ? `▶ Trắc nghiệm A/B/C/D (${effectivePlayCount} / ${selectedItems.length} mục)`
            : `▶ Trắc nghiệm A/B/C/D (${selectedItems.length} mục)`}
        </button>

        {activeTab === 'vocab' && (
          <button
            type="button"
            disabled={selectedItems.length === 0}
            onClick={() => onStartFalling(selectedItems, buildSessionLabel())}
            className="rounded-lg border border-accent/60 bg-[#1c3a6e] px-5 py-3.5 text-base font-semibold text-ink transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {quizSettings.limitEnabled && selectedItems.length > quizSettings.maxQuestions
              ? `▶ Chơi Rơi từ (PC) (${effectivePlayCount} / ${selectedItems.length} từ)`
              : `▶ Chơi Rơi từ (PC) (${selectedItems.length} từ)`}
          </button>
        )}
      </div>
    </div>
  );
}