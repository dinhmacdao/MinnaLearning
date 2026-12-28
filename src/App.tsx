import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from './hooks/useAuth';
import { useStudyData } from './hooks/useStudyData';
import {
  createQuizSession,
  loadQuizSettings,
  saveQuizSettings,
} from './engine/quizEngine';
import {
  loadFallingSettings,
  saveFallingSettings,
} from './engine/fallingEngine';
import type {
  AppScreen,
  FallingSettings,
  QuizDirection,
  QuizQuestion,
  QuizSettings,
  SessionSummary,
  StudyItem,
} from './types/study';
import { Topbar } from './components/layout/Topbar';
import { Toast } from './components/layout/Toast';
import { HomeScreen } from './components/home/HomeScreen';
import { QuizScreen } from './components/quiz/QuizScreen';
import { FallingScreen } from './components/falling/FallingScreen';
import { ResultsScreen } from './components/results/ResultsScreen';
import { DataManagerScreen } from './components/data/DataManagerScreen';

interface ActiveQuizSession {
  sessionId: number;
  questions: QuizQuestion[];
  sourceItemIds: string[];
  label: string;
  direction: QuizDirection;
}

interface ActiveFallingSession {
  sessionId: number;
  items: StudyItem[];
  sourceItemIds: string[];
  label: string;
}

function readInitialScreen(): AppScreen {
  if (typeof window !== 'undefined' && window.location.hash === '#data') {
    return 'data';
  }
  return 'home';
}

export default function App() {
  const { user, loading, actionPending, error, signInWithGoogle, logout, clearError } =
    useAuth();
  const {
    items,
    itemMap,
    existingIds,
    loading: dataLoading,
    error: dataError,
    stats,
  } = useStudyData();

  const [screen, setScreen] = useState<AppScreen>(readInitialScreen);
  const [quizSettings, setQuizSettings] = useState<QuizSettings>(() => loadQuizSettings());
  const [fallingSettings, setFallingSettings] = useState<FallingSettings>(() =>
    loadFallingSettings(),
  );
  const [activeQuiz, setActiveQuiz] = useState<ActiveQuizSession | null>(null);
  const [activeFalling, setActiveFalling] = useState<ActiveFallingSession | null>(null);
  const [lastSummary, setLastSummary] = useState<{
    summary: SessionSummary;
    label: string;
  } | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const sessionCounterRef = useRef<number>(0);

  const navigateTo = useCallback((next: AppScreen) => {
    setScreen(next);
    if (typeof window !== 'undefined') {
      const targetHash = next === 'data' ? '#data' : '#home';
      if (window.location.hash !== targetHash && (next === 'data' || next === 'home')) {
        window.history.replaceState(null, '', targetHash);
      }
    }
  }, []);

  const showToast = useCallback((msg: string, durationMs = 2500) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleChangeQuizSettings = useCallback((next: QuizSettings) => {
    setQuizSettings(next);
    saveQuizSettings(next);
  }, []);

  const handleChangeFallingSettings = useCallback((next: FallingSettings) => {
    setFallingSettings(next);
    saveFallingSettings(next);
  }, []);

  const handleStartQuiz = useCallback(
    (sessionItems: StudyItem[], label: string, directionOverride?: QuizDirection) => {
      if (sessionItems.length === 0) {
        showToast('Hãy chọn ít nhất 1 mục để bắt đầu.');
        return;
      }

      const direction = directionOverride ?? quizSettings.direction;
      const questions = createQuizSession(sessionItems, items, {
        displayMode: quizSettings.displayMode,
        direction,
      });

      sessionCounterRef.current += 1;
      setActiveQuiz({
        sessionId: sessionCounterRef.current,
        questions,
        sourceItemIds: sessionItems.map((it) => it.id),
        label,
        direction,
      });
      setLastSummary(null);
      navigateTo('quiz');
    },
    [items, navigateTo, quizSettings.direction, quizSettings.displayMode, showToast],
  );

  const handleStartFalling = useCallback(
    (sessionItems: StudyItem[], label: string) => {
      const playable = sessionItems.filter((it) => it.romaji.length > 0);
      if (playable.length === 0) {
        showToast('Các mục đã chọn chưa có đáp án romaji để chơi Rơi từ.');
        return;
      }

      sessionCounterRef.current += 1;
      setActiveFalling({
        sessionId: sessionCounterRef.current,
        items: playable,
        sourceItemIds: playable.map((it) => it.id),
        label,
      });
      setLastSummary(null);
      navigateTo('falling');
    },
    [navigateTo, showToast],
  );

  const handleQuizFinish = useCallback(
    (summary: SessionSummary) => {
      setLastSummary({
        summary,
        label: activeQuiz?.label ?? 'Phiên trắc nghiệm',
      });
      navigateTo('results');
    },
    [activeQuiz, navigateTo],
  );

  const handleFallingFinish = useCallback(
    (summary: SessionSummary) => {
      setLastSummary({
        summary,
        label: activeFalling?.label ?? 'Phiên Rơi từ (PC)',
      });
      navigateTo('results');
    },
    [activeFalling, navigateTo],
  );

  const handleRetrySameDeck = useCallback(() => {
    if (lastSummary?.summary.mode === 'falling' && activeFalling) {
      const hydrated = activeFalling.sourceItemIds
        .map((id) => itemMap.get(id))
        .filter((it): it is StudyItem => Boolean(it));

      if (hydrated.length === 0) {
        showToast('Bộ từ của phiên trước không còn dữ liệu.');
        navigateTo('home');
        return;
      }
      handleStartFalling(hydrated, activeFalling.label);
      return;
    }

    if (!activeQuiz) {
      navigateTo('home');
      return;
    }
    const hydrated = activeQuiz.sourceItemIds
      .map((id) => itemMap.get(id))
      .filter((it): it is StudyItem => Boolean(it));

    if (hydrated.length === 0) {
      showToast('Bộ từ của phiên trước không còn dữ liệu.');
      navigateTo('home');
      return;
    }
    handleStartQuiz(hydrated, activeQuiz.label, activeQuiz.direction);
  }, [
    activeFalling,
    activeQuiz,
    handleStartFalling,
    handleStartQuiz,
    itemMap,
    lastSummary,
    navigateTo,
    showToast,
  ]);

  const handleRetryWrongItems = useCallback(
    (wrongItems: StudyItem[]) => {
      if (wrongItems.length === 0) return;
      if (lastSummary?.summary.mode === 'falling') {
        handleStartFalling(
          wrongItems,
          `🔥 Rơi từ lại (${wrongItems.length} từ vừa sai)`,
        );
        return;
      }
      handleStartQuiz(
        wrongItems,
        `🔥 Ôn lại từ vừa sai (${wrongItems.length} từ)`,
        activeQuiz?.direction ?? quizSettings.direction,
      );
    },
    [activeQuiz, handleStartFalling, handleStartQuiz, lastSummary, quizSettings.direction],
  );

  return (
    <div className="flex min-h-screen flex-col bg-bg text-ink">
      <Topbar
        activeScreen={screen}
        totalItemsCount={stats.total}
        user={user}
        authLoading={loading}
        authActionPending={actionPending}
        onSignIn={signInWithGoogle}
        onLogout={logout}
        onOpenData={() => navigateTo('data')}
        onGoHome={() => navigateTo('home')}
      />

      <main className="mx-auto w-full max-w-[1060px] flex-1 px-5 py-6">
        {error && (
          <div className="mb-4 flex items-start justify-between gap-3 rounded-card border border-bad bg-[#3a2430] px-4 py-3 text-sm text-ink">
            <div>
              <p className="font-semibold text-bad">Lỗi xác thực Firebase</p>
              <p className="mt-0.5 text-ink/90">{error}</p>
            </div>
            <button
              type="button"
              onClick={clearError}
              className="rounded px-2 py-0.5 text-xs text-muted hover:text-ink"
            >
              Đóng
            </button>
          </div>
        )}

        {screen === 'data' && (
          <DataManagerScreen
            items={items}
            existingIds={existingIds}
            loading={dataLoading}
            error={dataError}
            canWrite={Boolean(user)}
            onNotify={showToast}
            onBackHome={() => navigateTo('home')}
          />
        )}

        {screen === 'home' && (
          <HomeScreen
            items={items}
            stats={stats}
            loading={dataLoading}
            dataError={dataError}
            quizSettings={quizSettings}
            fallingSettings={fallingSettings}
            onChangeQuizSettings={handleChangeQuizSettings}
            onChangeFallingSettings={handleChangeFallingSettings}
            onStartQuiz={handleStartQuiz}
            onStartFalling={handleStartFalling}
            onOpenData={() => navigateTo('data')}
          />
        )}

        {screen === 'quiz' && activeQuiz && (
          <QuizScreen
            key={activeQuiz.sessionId}
            questions={activeQuiz.questions}
            sessionLabel={activeQuiz.label}
            settings={quizSettings}
            canWrite={Boolean(user)}
            onFinish={handleQuizFinish}
            onAbort={() => navigateTo('home')}
            onNotify={showToast}
          />
        )}

        {screen === 'falling' && activeFalling && (
          <FallingScreen
            key={activeFalling.sessionId}
            items={activeFalling.items}
            sessionLabel={activeFalling.label}
            settings={fallingSettings}
            canWrite={Boolean(user)}
            onFinish={handleFallingFinish}
            onAbort={() => navigateTo('home')}
            onNotify={showToast}
          />
        )}

        {screen === 'results' && lastSummary && (
          <ResultsScreen
            summary={lastSummary.summary}
            sessionLabel={lastSummary.label}
            itemMap={itemMap}
            canWrite={Boolean(user)}
            onRetrySameDeck={handleRetrySameDeck}
            onRetryWrongItems={handleRetryWrongItems}
            onGoHome={() => navigateTo('home')}
            onNotify={showToast}
          />
        )}
      </main>

      <Toast message={toastMessage} />
    </div>
  );
}