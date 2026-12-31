import { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeNextWeakScore,
  formatFirestoreError,
  updateItemWeakScore,
  type FallingSettings,
  type SessionSummary,
  type StudyItem,
} from '@nihongo/shared';
import {
  createFallingSession,
  normalizeAnswer,
  type ActiveFallingWord,
  type FallingSession,
} from '../../engine/fallingEngine';

interface FallingScreenProps {
  items: StudyItem[];
  sessionLabel: string;
  settings: FallingSettings;
  canWrite: boolean;
  onFinish: (summary: SessionSummary) => void;
  onAbort: () => void;
  onNotify: (msg: string) => void;
}

interface WordDomEntry {
  el: HTMLDivElement;
  width: number;
}

const FEEDBACK_MS = 400;
const POP_MS = 180;
const FADE_MS = 900;
const MAX_FRAME_DELTA_MS = 100;

export function FallingScreen({
  items,
  sessionLabel,
  settings,
  canWrite,
  onFinish,
  onAbort,
  onNotify,
}: FallingScreenProps) {
  const gameAreaRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const sessionRef = useRef<FallingSession | null>(null);
  const wordElsRef = useRef(new Map<number, WordDomEntry>());
  const rafIdRef = useRef<number>(0);
  const elapsedMsRef = useRef<number>(0);
  const lastFrameTimeRef = useRef<number | null>(null);
  const isPausedRef = useRef<boolean>(false);
  const finishedRef = useRef<boolean>(false);
  const startedAtRef = useRef<number>(Date.now());
  const writeErrorNotifiedRef = useRef<boolean>(false);
  const finishTimerRef = useRef<number | null>(null);

  const [isPaused, setIsPaused] = useState(false);
  const [answerText, setAnswerText] = useState('');
  const [inputFeedback, setInputFeedback] = useState<'none' | 'correct' | 'wrong'>('none');
  const [hud, setHud] = useState({
    remaining: items.length,
    total: items.length,
    correct: 0,
    unknown: 0,
  });

  const feedbackTimerRef = useRef<number | null>(null);

  const syncWeakScore = useCallback(
    (item: StudyItem, isCorrect: boolean) => {
      if (!canWrite) return;
      const nextScore = computeNextWeakScore(item.weakScore, isCorrect);
      if (nextScore === item.weakScore) return;
      updateItemWeakScore(item.id, nextScore).catch((err) => {
        if (!writeErrorNotifiedRef.current) {
          writeErrorNotifiedRef.current = true;
          onNotify(formatFirestoreError(err));
        }
      });
    },
    [canWrite, onNotify],
  );

  const syncGameAreaSize = useCallback(() => {
    const area = gameAreaRef.current;
    const session = sessionRef.current;
    if (!area || !session) return;
    const rect = area.getBoundingClientRect();
    session.state.settings.areaWidth = Math.max(320, rect.width);
    session.state.settings.areaHeight = Math.max(240, rect.height);
  }, []);

  const clearWordEls = useCallback(() => {
    for (const entry of wordElsRef.current.values()) {
      entry.el.remove();
    }
    wordElsRef.current.clear();
  }, []);

  const flashInput = useCallback((kind: 'correct' | 'wrong') => {
    setInputFeedback('none');
    window.requestAnimationFrame(() => {
      setInputFeedback(kind);
    });
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setInputFeedback('none');
      feedbackTimerRef.current = null;
    }, FEEDBACK_MS);
  }, []);

  const destroyWordDom = useCallback((word: ActiveFallingWord) => {
    const entry = wordElsRef.current.get(word.id);
    if (!entry) return;
    entry.el.classList.add('pop');
    wordElsRef.current.delete(word.id);
    window.setTimeout(() => entry.el.remove(), POP_MS);
  }, []);

  const togglePause = useCallback(() => {
    if (finishedRef.current) return;
    setIsPaused((prev) => {
      const next = !prev;
      isPausedRef.current = next;
      if (!next) {
        lastFrameTimeRef.current = performance.now();
        window.requestAnimationFrame(() => inputRef.current?.focus());
      }
      return next;
    });
  }, []);

  const completeSession = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    window.cancelAnimationFrame(rafIdRef.current);
    rafIdRef.current = 0;
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }

    const session = sessionRef.current;
    clearWordEls();

    const correctCount = session ? session.state.correctItems.length : 0;
    const unknownItems = session ? session.state.unknownItems : [];
    const total = correctCount + unknownItems.length;

    if (total === 0) {
      onAbort();
      return;
    }

    onFinish({
      mode: 'falling',
      total,
      correctCount,
      unknownItems,
      startedAt: startedAtRef.current,
      finishedAt: Date.now(),
    });
  }, [clearWordEls, onAbort, onFinish]);

  // Main game loop initialization
  useEffect(() => {
    finishedRef.current = false;
    isPausedRef.current = false;
    elapsedMsRef.current = 0;
    lastFrameTimeRef.current = performance.now();
    startedAtRef.current = Date.now();

    const session = createFallingSession(items, settings);
    sessionRef.current = session;
    syncGameAreaSize();

    setHud({
      remaining: session.state.queue.length,
      total: session.state.queue.length,
      correct: 0,
      unknown: 0,
    });

    const focusRaf = window.requestAnimationFrame(() => {
      syncGameAreaSize();
      inputRef.current?.focus();
    });

    const gameFrame = (now: number) => {
      if (finishedRef.current) return;
      const s = sessionRef.current;
      const area = gameAreaRef.current;
      if (!s || !area) return;

      if (!isPausedRef.current) {
        const last = lastFrameTimeRef.current ?? now;
        const delta = Math.min(Math.max(0, now - last), MAX_FRAME_DELTA_MS);
        lastFrameTimeRef.current = now;
        elapsedMsRef.current += delta;

        const elapsed = elapsedMsRef.current;
        s.spawn(elapsed);
        const { expiredItems } = s.update(elapsed);

        for (const expired of expiredItems) {
          syncWeakScore(expired, false);
        }

        // Render active words via direct DOM manipulation without per-frame layout reads
        const bottomY = Math.max(0, s.state.settings.areaHeight - s.state.settings.wordHeight);
        for (const w of s.state.active) {
          let entry = wordElsRef.current.get(w.id);
          if (!entry) {
            const el = document.createElement('div');
            el.className = 'falling-word';
            el.textContent = w.prompt;
            area.appendChild(el);
            // Measure rendered width once on creation (zero reflow during 60fps updates)
            const measuredWidth = Math.max(el.offsetWidth, 24);
            w.estWidth = measuredWidth;
            entry = { el, width: measuredWidth };
            wordElsRef.current.set(w.id, entry);
          }

          const y = Math.min(w.y, bottomY);
          const maxX = Math.max(0, s.state.settings.areaWidth - entry.width);
          const x = Math.min(w.x, maxX);
          entry.el.style.setProperty('--tx', `${x}px`);
          entry.el.style.setProperty('--ty', `${y}px`);

          entry.el.classList.toggle('warn', w.state === 'dwell' && w.warnAt !== null);
          entry.el.classList.toggle('danger', w.state === 'dwell' && w.dangerAt !== null);
        }

        // Fade out expired DOM nodes
        const activeIds = new Set(s.state.active.map((w) => w.id));
        for (const [id, entry] of [...wordElsRef.current]) {
          if (!activeIds.has(id)) {
            entry.el.classList.add('fade');
            wordElsRef.current.delete(id);
            window.setTimeout(() => entry.el.remove(), FADE_MS);
          }
        }

        const remaining =
          s.state.queue.length - s.state.queueIndex + s.state.active.length;
        const total =
          s.state.correctItems.length + s.state.unknownItems.length + remaining;

        setHud((prev) => {
          if (
            prev.remaining === remaining &&
            prev.total === total &&
            prev.correct === s.state.correctItems.length &&
            prev.unknown === s.state.unknownItems.length
          ) {
            return prev;
          }
          return {
            remaining,
            total,
            correct: s.state.correctItems.length,
            unknown: s.state.unknownItems.length,
          };
        });

        if (s.isDone()) {
          completeSession();
          return;
        }
      } else {
        lastFrameTimeRef.current = now;
      }

      rafIdRef.current = window.requestAnimationFrame(gameFrame);
    };

    rafIdRef.current = window.requestAnimationFrame(gameFrame);

    const handleResize = () => syncGameAreaSize();
    const handleVisibility = () => {
      if (document.hidden && !isPausedRef.current && !finishedRef.current) {
        isPausedRef.current = true;
        setIsPaused(true);
      }
    };

    window.addEventListener('resize', handleResize);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.cancelAnimationFrame(focusRaf);
      window.cancelAnimationFrame(rafIdRef.current);
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
      }
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibility);
      clearWordEls();
    };
  }, [clearWordEls, completeSession, items, settings, syncGameAreaSize, syncWeakScore]);

  // Keyboard shortcut: Esc to Pause / Resume
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        togglePause();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePause]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPausedRef.current || finishedRef.current) return;
    const session = sessionRef.current;
    if (!session) return;

    const raw = answerText;
    setAnswerText('');

    const matched = session.submit(raw, elapsedMsRef.current);
    if (matched) {
      flashInput('correct');
      destroyWordDom(matched);
      syncWeakScore(matched.item, true);
      if (session.isDone()) {
        // Brief pause so the final word pop animation plays cleanly
        window.cancelAnimationFrame(rafIdRef.current);
        finishTimerRef.current = window.setTimeout(() => {
          completeSession();
        }, POP_MS);
      }
    } else if (normalizeAnswer(raw) !== '') {
      flashInput('wrong');
    }

    inputRef.current?.focus();
  };

  return (
    <div className="flex h-[calc(100vh-110px)] min-h-[480px] flex-col">
      {/* HUD */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-4 text-muted">
          <span className="font-medium text-ink">{sessionLabel}</span>
          <span>
            Còn lại:{' '}
            <strong className="text-ink">
              {hud.remaining} / {hud.total}
            </strong>
          </span>
          <span className="text-ok">Đúng: {hud.correct}</span>
          <span className="text-bad">Chưa thuộc: {hud.unknown}</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={togglePause}
            className="rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-1.5 text-xs font-medium text-ink transition hover:border-accent"
          >
            {isPaused ? '▶ Tiếp tục (Esc)' : '⏸ Tạm dừng (Esc)'}
          </button>
          <button
            type="button"
            onClick={() => {
              finishedRef.current = true;
              window.cancelAnimationFrame(rafIdRef.current);
              onAbort();
            }}
            className="rounded-lg border border-[#2e3a54] bg-transparent px-3 py-1.5 text-xs text-muted transition hover:border-bad hover:text-bad"
          >
            ■ Thoát
          </button>
        </div>
      </div>

      {!canWrite && (
        <div className="mb-2 rounded-lg border border-warn/40 bg-warn/10 px-3.5 py-1.5 text-xs text-warn">
          Bạn chưa đăng nhập Google — phiên chơi vẫn hoạt động bình thường nhưng thay đổi{' '}
          <code>weakScore</code> sẽ không lưu lên Firebase.
        </div>
      )}

      {/* Game Area */}
      <div
        ref={gameAreaRef}
        onMouseDown={(e) => {
          if (!isPausedRef.current) {
            e.preventDefault();
            inputRef.current?.focus();
          }
        }}
        className="relative min-h-[240px] flex-1 overflow-hidden rounded-card border border-[#262f42] bg-[#0b0f16]"
      >
        {/* Bottom danger line */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px]"
          style={{
            background:
              'linear-gradient(90deg, transparent, rgba(240, 97, 109, 0.6), transparent)',
          }}
        />

        {/* Pause Overlay */}
        {isPaused && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-[#0b0f16]/85 backdrop-blur-sm">
            <div className="text-xl font-semibold text-ink">⏸ Đang tạm dừng</div>
            <p className="text-xs text-muted">
              Nhấn <kbd className="rounded bg-panel-2 px-1.5 py-0.5 text-ink">Esc</kbd> hoặc bấm nút
              bên dưới để tiếp tục.
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={togglePause}
                className="rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
              >
                ▶ Tiếp tục
              </button>
              <button
                type="button"
                onClick={completeSession}
                className="rounded-lg border border-[#2e3a54] bg-panel-2 px-4 py-2.5 text-sm text-ink transition hover:border-accent"
              >
                {hud.correct + hud.unknown > 0
                  ? 'Kết thúc & Xem kết quả'
                  : 'Về màn hình chính'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Answer Input Bar */}
      <form onSubmit={handleSubmit} autoComplete="off" className="mt-3">
        <input
          ref={inputRef}
          type="text"
          value={answerText}
          disabled={isPaused}
          onChange={(e) => setAnswerText(e.target.value)}
          placeholder="Gõ romaji rồi nhấn Enter… (Nhấn Esc để tạm dừng)"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          className={`w-full rounded-lg border-2 border-[#2e3a54] bg-panel px-4 py-3 text-lg text-ink outline-none transition focus:border-accent disabled:opacity-50 ${
            inputFeedback === 'correct'
              ? 'falling-input-correct'
              : inputFeedback === 'wrong'
                ? 'falling-input-wrong'
                : ''
          }`}
        />
      </form>
    </div>
  );
}
