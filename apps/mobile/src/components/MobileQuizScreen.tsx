import { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeNextWeakScore,
  DOMAIN_LABELS,
  SUBTYPE_LABELS,
  updateItemWeakScore,
  type QuizOption,
  type QuizQuestion,
  type QuizSettings,
  type SessionSummary,
  type StudyItem,
} from '@nihongo/shared';

interface MobileQuizScreenProps {
  questions: QuizQuestion[];
  sessionLabel: string;
  settings: QuizSettings;
  itemMap: ReadonlyMap<string, StudyItem>;
  canWriteFirestore: boolean;
  onRecordLocalWeak: (id: string, nextWeakScore: number) => void;
  onToggleStar: (item: StudyItem) => void;
  onFinish: (summary: SessionSummary) => void;
  onAbort: () => void;
}

const LETTERS = ['A', 'B', 'C', 'D'] as const;

const DIRECTION_HINTS: Record<QuizQuestion['direction'], string> = {
  prompt_to_meaning: 'Chọn nghĩa / công thức đúng',
  prompt_to_reading: 'Chọn cách đọc đúng',
  meaning_to_prompt: 'Chọn từ / mẫu tiếng Nhật đúng',
};

export function MobileQuizScreen({
  questions,
  sessionLabel,
  settings,
  itemMap,
  canWriteFirestore,
  onRecordLocalWeak,
  onToggleStar,
  onFinish,
  onAbort,
}: MobileQuizScreenProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongItems, setWrongItems] = useState<StudyItem[]>([]);
  const [countdownProgress, setCountdownProgress] = useState(100);

  const startedAtRef = useRef(Date.now());
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const correctCountRef = useRef(0);
  const wrongItemsRef = useRef<StudyItem[]>([]);
  const starredInSessionRef = useRef<Map<string, StudyItem>>(new Map());

  const currentQuestion = questions[currentIndex] ?? null;
  const isAnswered = selectedOptionId !== null;
  const isSelectedCorrect =
    isAnswered &&
    currentQuestion !== null &&
    selectedOptionId === currentQuestion.correctOptionId;

  const liveCurrentItem = currentQuestion
    ? (itemMap.get(currentQuestion.item.id) ?? currentQuestion.item)
    : null;
  const isCurrentStarred = Boolean(liveCurrentItem?.starred);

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

  const handleToggleCurrentStar = () => {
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
  };

  const handleSelectOption = useCallback(
    (option: QuizOption) => {
      if (!currentQuestion || selectedOptionId !== null) return;

      clearTimers();
      setSelectedOptionId(option.id);

      const isCorrect = option.isCorrect;
      const nextWeak = computeNextWeakScore(currentQuestion.item.weakScore, isCorrect);

      if (isCorrect) {
        correctCountRef.current += 1;
        setCorrectCount(correctCountRef.current);
      } else {
        wrongItemsRef.current = [
          ...wrongItemsRef.current,
          { ...currentQuestion.item, weakScore: nextWeak },
        ];
        setWrongItems(wrongItemsRef.current);
      }

      onRecordLocalWeak(currentQuestion.item.id, nextWeak);

      if (canWriteFirestore && nextWeak !== currentQuestion.item.weakScore) {
        void updateItemWeakScore(currentQuestion.item.id, nextWeak).catch(() => {});
      }

      const delayMs = settings.wrongDelayMs;
      const startTime = performance.now();
      setCountdownProgress(100);
      const tick = (now: number) => {
        const elapsed = now - startTime;
        setCountdownProgress(Math.max(0, 100 - (elapsed / delayMs) * 100));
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
      canWriteFirestore,
      clearTimers,
      currentQuestion,
      onRecordLocalWeak,
      selectedOptionId,
      settings.wrongDelayMs,
    ],
  );

  const handleExit = () => {
    const answered = correctCountRef.current + wrongItemsRef.current.length;
    if (answered === 0 && starredInSessionRef.current.size === 0) {
      clearTimers();
      onAbort();
      return;
    }
    finishSession(answered);
  };

  if (!currentQuestion || !liveCurrentItem) {
    return null;
  }

  const item = liveCurrentItem;
  const progressPct = Math.round(((currentIndex + (isAnswered ? 1 : 0)) / questions.length) * 100);

  return (
    <div className="flex min-h-[calc(100dvh-24px)] flex-col gap-3.5 pb-6">
      {/* Top Quiz HUD */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleExit}
          className="rounded-lg border border-[#2e3a54] bg-panel px-3 py-1.5 text-xs font-medium text-ink active:scale-95"
        >
          ← Thoát
        </button>

        <div className="min-w-0 flex-1 text-center">
          <div className="truncate text-xs font-medium text-muted">{sessionLabel}</div>
          <div className="mt-0.5 flex items-center justify-center gap-3 text-xs">
            <span className="font-semibold text-ink">
              {currentIndex + 1}/{questions.length}
            </span>
            <span className="text-ok">✓ {correctCount}</span>
            <span className="text-bad">✕ {wrongItems.length}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggleCurrentStar}
          aria-label={isCurrentStarred ? 'Bỏ đánh dấu sao' : 'Đánh dấu sao từ này'}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition active:scale-95 ${
            isCurrentStarred
              ? 'border-warn bg-warn/20 text-warn'
              : 'border-[#2e3a54] bg-panel text-muted'
          }`}
        >
          <span className="text-sm leading-none">{isCurrentStarred ? '★' : '☆'}</span>
          <span>Lưu</span>
        </button>
      </div>

      {/* Progress bar */}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-panel-2">
        <div
          className="h-full bg-accent transition-all duration-200"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Question Card */}
      <section className="flex flex-col items-center justify-center rounded-card border border-[#262f42] bg-panel px-5 py-6 text-center">
        <div className="mb-2.5 flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
          <span className="rounded-full border border-[#2e3a54] bg-panel-2 px-2.5 py-0.5 text-muted">
            {DOMAIN_LABELS[item.domain]} · {item.groupTitle}
          </span>
          <span className="rounded-full bg-[#1c3a6e] px-2.5 py-0.5 text-[#bcd3f8]">
            {SUBTYPE_LABELS[item.subType]}
          </span>
        </div>

        <p className="text-[11px] uppercase tracking-wider text-muted">
          {DIRECTION_HINTS[currentQuestion.direction]}
        </p>

        <div className="mt-3 break-words text-3xl font-bold leading-snug text-ink">
          {currentQuestion.promptText}
        </div>

        {currentQuestion.promptSubtext && (
          <div className="mt-1.5 text-sm text-muted">{currentQuestion.promptSubtext}</div>
        )}
      </section>

      {/* Stacked Touch-Friendly A/B/C/D Options */}
      <div className="flex flex-1 flex-col gap-2.5">
        {currentQuestion.options.map((option, idx) => {
          const isThisSelected = selectedOptionId === option.id;
          const isThisCorrect = option.isCorrect;

          let style = 'border-[#2e3a54] bg-panel text-ink active:scale-[0.985]';
          if (isAnswered) {
            if (isThisCorrect) {
              style = 'border-ok bg-[#12351f] text-ink';
            } else if (isThisSelected && !isThisCorrect) {
              style = 'border-bad bg-[#3a161b] text-ink animate-[answer-shake_0.18s_linear]';
            } else {
              style = 'border-[#262f42] bg-panel/60 text-muted opacity-55';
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
              className={`flex min-h-[60px] w-full items-center gap-3.5 rounded-card border-2 px-4 py-3 text-left transition ${style}`}
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-sm font-bold ${
                  isAnswered && isThisCorrect
                    ? 'border-ok bg-ok/20 text-ok'
                    : isAnswered && isThisSelected && !isThisCorrect
                      ? 'border-bad bg-bad/20 text-bad'
                      : 'border-[#3a4763] bg-panel-2 text-muted'
                }`}
              >
                {LETTERS[idx] ?? idx + 1}
              </span>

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

      {/* Detailed Feedback Card (shown for BOTH correct & wrong answers; tap to skip) */}
      {isAnswered && (
        <button
          type="button"
          onClick={advanceToNext}
          className={`w-full rounded-card border p-4 text-left active:scale-[0.99] ${
            isSelectedCorrect
              ? 'border-ok/60 bg-[#122b1e]'
              : 'border-bad/60 bg-[#2a1822]'
          }`}
        >
          <div
            className={`flex items-center justify-between text-[11px] font-semibold uppercase ${
              isSelectedCorrect ? 'text-ok' : 'text-bad'
            }`}
          >
            <span>{isSelectedCorrect ? '✓ Chính xác!' : 'Đáp án đúng'}</span>
            <span className="font-normal text-muted">Chạm để qua câu →</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
            <span className="text-lg font-bold text-ink">{item.prompt}</span>
            {item.kana && <span className="text-sm text-ok">{item.kana}</span>}
            {item.romaji.length > 0 && (
              <span className="font-mono text-xs text-muted">
                [{item.romaji.join(', ')}]
              </span>
            )}
          </div>
          <div className="mt-0.5 text-sm text-ink/95">{item.meaning}</div>
          {item.note && <div className="mt-1 text-xs text-warn">{item.note}</div>}
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-bg/70">
            <div
              className={`h-full ${isSelectedCorrect ? 'bg-ok' : 'bg-bad'}`}
              style={{ width: `${countdownProgress}%` }}
            />
          </div>
        </button>
      )}
    </div>
  );
}
