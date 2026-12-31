import { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeNextWeakScore,
  DOMAIN_LABELS,
  formatFirestoreError,
  SUBTYPE_LABELS,
  updateItemWeakScore,
  type QuizOption,
  type QuizQuestion,
  type QuizSettings,
  type SessionSummary,
  type StudyItem,
} from '@nihongo/shared';

interface QuizScreenProps {
  questions: QuizQuestion[];
  sessionLabel: string;
  settings: QuizSettings;
  itemMap: ReadonlyMap<string, StudyItem>;
  canWrite: boolean;
  onToggleStar: (item: StudyItem) => void;
  onFinish: (summary: SessionSummary) => void;
  onAbort: () => void;
  onNotify: (message: string) => void;
}

const SHORTCUT_KEYS = [
  { num: '1', letter: 'A' },
  { num: '2', letter: 'B' },
  { num: '3', letter: 'C' },
  { num: '4', letter: 'D' },
] as const;

const DIRECTION_HINTS: Record<QuizQuestion['direction'], string> = {
  prompt_to_meaning: 'Chọn nghĩa / công thức đúng',
  prompt_to_reading: 'Chọn cách đọc đúng',
  meaning_to_prompt: 'Chọn từ / mẫu tiếng Nhật đúng',
};

export function QuizScreen({
  questions,
  sessionLabel,
  settings,
  itemMap,
  canWrite,
  onToggleStar,
  onFinish,
  onAbort,
  onNotify,
}: QuizScreenProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongItems, setWrongItems] = useState<StudyItem[]>([]);
  const [countdownProgress, setCountdownProgress] = useState<number>(100);

  const startedAtRef = useRef<number>(Date.now());
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const syncWarnedRef = useRef<boolean>(false);

  // Refs keeping latest session totals for finish callback
  const correctCountRef = useRef(0);
  const wrongItemsRef = useRef<StudyItem[]>([]);
  const starredInSessionRef = useRef<Map<string, StudyItem>>(new Map());

  const currentQuestion = questions[currentIndex] ?? null;
  const liveCurrentItem = currentQuestion
    ? (itemMap.get(currentQuestion.item.id) ?? currentQuestion.item)
    : null;
  const isCurrentStarred = Boolean(liveCurrentItem?.starred);
  const isAnswered = selectedOptionId !== null;
  const isSelectedCorrect =
    isAnswered &&
    currentQuestion !== null &&
    selectedOptionId === currentQuestion.correctOptionId;

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const finishSession = useCallback(
    (answeredTotal: number) => {
      clearTimers();
      onFinish({
        mode: 'quiz',
        total: answeredTotal,
        correctCount: correctCountRef.current,
        unknownItems: wrongItemsRef.current,
        starredItems: Array.from(starredInSessionRef.current.values()),
        startedAt: startedAtRef.current,
        finishedAt: Date.now(),
      });
    },
    [clearTimers, onFinish],
  );

  const advanceToNext = useCallback(() => {
    clearTimers();
    const nextIdx = currentIndex + 1;
    if (nextIdx >= questions.length) {
      finishSession(questions.length);
      return;
    }
    setSelectedOptionId(null);
    setCountdownProgress(100);
    setCurrentIndex(nextIdx);
  }, [clearTimers, currentIndex, finishSession, questions.length]);

  const handleSelectOption = useCallback(
    (option: QuizOption) => {
      if (!currentQuestion || selectedOptionId !== null) return;

      clearTimers();
      setSelectedOptionId(option.id);

      const isCorrect = option.isCorrect;
      const nextWeakScore = computeNextWeakScore(
        currentQuestion.item.weakScore,
        isCorrect,
      );

      if (isCorrect) {
        correctCountRef.current += 1;
        setCorrectCount(correctCountRef.current);
      } else {
        const updatedItem: StudyItem = {
          ...currentQuestion.item,
          weakScore: nextWeakScore,
        };
        wrongItemsRef.current = [...wrongItemsRef.current, updatedItem];
        setWrongItems(wrongItemsRef.current);
      }

      // Sync weakScore to Firestore immediately if signed in
      if (canWrite && nextWeakScore !== currentQuestion.item.weakScore) {
        void updateItemWeakScore(currentQuestion.item.id, nextWeakScore).catch((err) => {
          if (!syncWarnedRef.current) {
            syncWarnedRef.current = true;
            onNotify(`Không thể lưu weakScore: ${formatFirestoreError(err)}`);
          }
        });
      }

      const delayMs = settings.wrongDelayMs;
      const startTime = performance.now();
      setCountdownProgress(100);
      const tick = (now: number) => {
        const elapsed = now - startTime;
        const pct = Math.max(0, 100 - (elapsed / delayMs) * 100);
        setCountdownProgress(pct);
        if (elapsed < delayMs) {
          rafRef.current = window.requestAnimationFrame(tick);
        }
      };
      rafRef.current = window.requestAnimationFrame(tick);

      timerRef.current = window.setTimeout(() => {
        advanceToNext();
      }, delayMs);
    },
    [
      advanceToNext,
      canWrite,
      clearTimers,
      currentQuestion,
      onNotify,
      selectedOptionId,
      settings.wrongDelayMs,
    ],
  );

  const handleToggleCurrentStar = useCallback(() => {
    if (!liveCurrentItem) return;
    const willBeStarred = !liveCurrentItem.starred;
    if (willBeStarred) {
      starredInSessionRef.current.set(liveCurrentItem.id, {
        ...liveCurrentItem,
        starred: true,
      });
    } else {
      starredInSessionRef.current.delete(liveCurrentItem.id);
    }
    onToggleStar(liveCurrentItem);
  }, [liveCurrentItem, onToggleStar]);

  // Keyboard shortcuts: 1-4 / A-D to answer; S to star; Space / Enter to skip countdown
  useEffect(() => {
    if (!currentQuestion) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 's') {
        e.preventDefault();
        handleToggleCurrentStar();
        return;
      }

      if (selectedOptionId === null) {
        let optIdx = -1;
        if (key === '1' || key === 'a') optIdx = 0;
        else if (key === '2' || key === 'b') optIdx = 1;
        else if (key === '3' || key === 'c') optIdx = 2;
        else if (key === '4' || key === 'd') optIdx = 3;

        if (optIdx >= 0 && optIdx < currentQuestion.options.length) {
          e.preventDefault();
          handleSelectOption(currentQuestion.options[optIdx]);
        }
      } else if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        advanceToNext();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    advanceToNext,
    currentQuestion,
    handleSelectOption,
    handleToggleCurrentStar,
    selectedOptionId,
  ]);

  const handleEndEarly = () => {
    const answered = correctCountRef.current + wrongItemsRef.current.length;
    if (answered === 0) {
      clearTimers();
      onAbort();
      return;
    }
    finishSession(answered);
  };

  if (!currentQuestion) {
    return (
      <div className="rounded-card border border-[#262f42] bg-panel p-6 text-center">
        <p className="text-sm text-muted">Không có câu hỏi nào trong phiên này.</p>
        <button
          type="button"
          onClick={onAbort}
          className="mt-3 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white"
        >
          ← Về màn hình chính
        </button>
      </div>
    );
  }

  const progressPct = Math.round(((currentIndex + (isAnswered ? 1 : 0)) / questions.length) * 100);
  const item = liveCurrentItem ?? currentQuestion.item;

  return (
    <div className="mx-auto max-w-[820px] space-y-4">
      {/* HUD */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-[#262f42] bg-panel px-4 py-3">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-ink">{sessionLabel}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-muted">
            <span>
              Câu <strong className="text-ink">{currentIndex + 1}</strong> / {questions.length}
            </span>
            <span className="text-ok">Đúng: {correctCount}</span>
            <span className="text-bad">Sai: {wrongItems.length}</span>
            <span>
              Hiển thị:{' '}
              <strong className="text-ink">
                {settings.displayMode === 'romaji' ? 'Romaji' : 'Kana + Kanji'}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleCurrentStar}
            title="Đánh dấu sao để xem lại sau phiên (phím S)"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              isCurrentStarred
                ? 'border-warn bg-warn/20 text-warn'
                : 'border-[#2e3a54] bg-panel-2 text-muted hover:border-warn hover:text-warn'
            }`}
          >
            <span className="text-sm leading-none">{isCurrentStarred ? '★' : '☆'}</span>
            <span>{isCurrentStarred ? 'Đã lưu (S)' : 'Lưu xem lại (S)'}</span>
          </button>

          <button
            type="button"
            onClick={handleEndEarly}
            className="rounded-lg border border-[#2e3a54] bg-transparent px-3 py-1.5 text-xs font-medium text-muted transition hover:border-bad hover:text-bad"
          >
            ■ Kết thúc
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-panel-2">
        <div
          className="h-full bg-accent transition-all duration-200"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {!canWrite && (
        <div className="rounded-lg border border-warn/40 bg-warn/10 px-3.5 py-2 text-xs text-warn">
          Bạn chưa đăng nhập Google — phiên học vẫn hoạt động bình thường nhưng thay đổi{' '}
          <code>weakScore</code> sẽ không lưu lên Firebase.
        </div>
      )}

      {/* Question Card */}
      <section className="rounded-card border border-[#262f42] bg-panel p-6 text-center">
        <div className="mb-3 flex flex-wrap items-center justify-center gap-2 text-xs">
          <span className="rounded-full border border-[#2e3a54] bg-panel-2 px-2.5 py-0.5 text-muted">
            {DOMAIN_LABELS[item.domain]} · {item.groupTitle}
          </span>
          <span className="rounded-full bg-[#1c3a6e] px-2.5 py-0.5 text-[#bcd3f8]">
            {SUBTYPE_LABELS[item.subType]}
          </span>
          {item.weakScore > 0 && (
            <span className="rounded-full bg-bad/20 px-2.5 py-0.5 font-semibold text-bad">
              Từ yếu ({item.weakScore})
            </span>
          )}
        </div>

        <p className="text-xs uppercase tracking-wider text-muted">
          {DIRECTION_HINTS[currentQuestion.direction]}
        </p>

        <div className="mt-3 break-words text-3xl font-bold leading-snug text-ink sm:text-4xl">
          {currentQuestion.promptText}
        </div>

        {currentQuestion.promptSubtext && (
          <div className="mt-1.5 text-base text-muted">{currentQuestion.promptSubtext}</div>
        )}
      </section>

      {/* Answer Options (2-4 buttons depending on available pool) */}
      <div className="grid gap-3 sm:grid-cols-2">
        {currentQuestion.options.map((option, idx) => {
          const shortcut = SHORTCUT_KEYS[idx];
          const isThisSelected = selectedOptionId === option.id;
          const isThisCorrect = option.isCorrect;

          let cardStyle =
            'border-[#2e3a54] bg-panel hover:border-accent hover:bg-panel-2 text-ink';
          if (isAnswered) {
            if (isThisCorrect) {
              cardStyle = 'border-ok bg-[#12351f] text-ink';
            } else if (isThisSelected && !isThisCorrect) {
              cardStyle =
                'border-bad bg-[#3a161b] text-ink animate-[answer-shake_0.18s_linear]';
            } else {
              cardStyle = 'border-[#262f42] bg-panel/60 text-muted opacity-60';
            }
          }

          return (
            <button
              key={option.id}
              type="button"
              onClick={() => {
                if (!isAnswered) {
                  handleSelectOption(option);
                } else {
                  advanceToNext();
                }
              }}
              className={`group flex min-h-[76px] items-center gap-3.5 rounded-card border-2 px-4 py-3.5 text-left transition ${cardStyle}`}
            >
              {shortcut && (
                <span
                  className={`flex h-9 w-9 shrink-0 flex-col items-center justify-center rounded-lg border text-xs font-bold leading-none ${
                    isAnswered && isThisCorrect
                      ? 'border-ok bg-ok/20 text-ok'
                      : isAnswered && isThisSelected && !isThisCorrect
                        ? 'border-bad bg-bad/20 text-bad'
                        : 'border-[#3a4763] bg-panel-2 text-muted group-hover:border-accent group-hover:text-accent'
                  }`}
                >
                  <span>{shortcut.letter}</span>
                  <span className="mt-0.5 text-[10px] font-normal opacity-75">
                    {shortcut.num}
                  </span>
                </span>
              )}

              <div className="min-w-0 flex-1">
                <div className="break-words text-base font-semibold leading-snug">
                  {option.label}
                </div>
                {option.secondaryLabel && (
                  <div className="mt-0.5 break-words text-xs text-muted">
                    {option.secondaryLabel}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Detailed Feedback Card (shown for BOTH correct & wrong answers) + Countdown Skip */}
      {isAnswered && (
        <div
          onClick={advanceToNext}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.code === 'Space' || e.key === 'Enter') {
              e.preventDefault();
              advanceToNext();
            }
          }}
          className={`cursor-pointer rounded-card border p-4 transition ${
            isSelectedCorrect
              ? 'border-ok/60 bg-[#122b1e] hover:border-ok'
              : 'border-bad/60 bg-[#2a1822] hover:border-bad'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div
                className={`text-xs font-semibold uppercase tracking-wider ${
                  isSelectedCorrect ? 'text-ok' : 'text-bad'
                }`}
              >
                {isSelectedCorrect ? '✓ Chính xác!' : 'Chưa chính xác — Đáp án đúng:'}
              </div>
              <div className="flex flex-wrap items-baseline gap-2.5">
                <span className="text-lg font-bold text-ink">{item.prompt}</span>
                {item.kana && <span className="text-sm text-ok">{item.kana}</span>}
                {item.romaji.length > 0 && (
                  <span className="font-mono text-xs text-muted">
                    [{item.romaji.join(', ')}]
                  </span>
                )}
              </div>
              <div className="text-sm text-ink/95">{item.meaning}</div>
              {item.note && (
                <div className="text-xs text-warn">
                  <strong>Ghi chú:</strong> {item.note}
                </div>
              )}
            </div>

            <span className="shrink-0 rounded-md border border-[#3a4763] bg-panel-2 px-2.5 py-1 text-xs text-ink">
              Space / Enter / Click để qua câu →
            </span>
          </div>

          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-bg/70">
            <div
              className={`h-full ${isSelectedCorrect ? 'bg-ok' : 'bg-bad'}`}
              style={{ width: `${countdownProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Shortcut Footer Hint */}
      {!isAnswered && (
        <p className="text-center text-xs text-muted">
          Phím tắt PC: nhấn{' '}
          <kbd className="rounded border border-[#2e3a54] bg-panel-2 px-1.5 py-0.5 font-mono text-ink">
            1
          </kbd>
          –
          <kbd className="rounded border border-[#2e3a54] bg-panel-2 px-1.5 py-0.5 font-mono text-ink">
            {currentQuestion.options.length}
          </kbd>{' '}
          hoặc{' '}
          <kbd className="rounded border border-[#2e3a54] bg-panel-2 px-1.5 py-0.5 font-mono text-ink">
            A
          </kbd>
          –
          <kbd className="rounded border border-[#2e3a54] bg-panel-2 px-1.5 py-0.5 font-mono text-ink">
            {SHORTCUT_KEYS[currentQuestion.options.length - 1]?.letter ?? 'D'}
          </kbd>{' '}
          để chọn nhanh đáp án.
        </p>
      )}
    </div>
  );
}
