import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import {
  createQuizSession,
  loadQuizSettings,
  saveQuizSettings,
  updateItemStarred,
  useAuth,
  useStudyData,
  useStudySelection,
  type DomainType,
  type QuizDirection,
  type QuizQuestion,
  type QuizSettings,
  type SessionSummary,
  type StudyItem,
} from '@nihongo/shared';
import { useLocalWeakOverlay } from './hooks/useLocalWeakOverlay';
import { MobileHomeScreen } from './components/MobileHomeScreen';
import { MobileWeakScreen } from './components/MobileWeakScreen';
import { MobileListScreen } from './components/MobileListScreen';
import { MobileSettingsScreen } from './components/MobileSettingsScreen';
import { MobileQuizScreen } from './components/MobileQuizScreen';
import { MobileResultsScreen } from './components/MobileResultsScreen';

type MainTab = 'study' | 'review' | 'lists' | 'settings';
type MobileScreen = 'tabs' | 'quiz' | 'results';

interface ActiveMobileQuiz {
  sessionId: number;
  questions: QuizQuestion[];
  sourceItemIds: string[];
  label: string;
  direction: QuizDirection;
}

export default function App() {
  const { user } = useAuth();
  const {
    items: firestoreItems,
    loading: dataLoading,
    error: dataError,
  } = useStudyData();
  const {
    items,
    itemMap,
    stats,
    localOverrideCount,
    setLocalWeakScore,
    setLocalStarred,
    setLocalItemEdit,
    setLocalGroupTitle,
    clearLocalWeakOverlay,
  } = useLocalWeakOverlay(firestoreItems);

  const {
    selection,
    setActiveTab,
    toggleGroup,
    setDomainGroups,
    pruneInvalidGroups,
    toggleGrammarSubType,
    toggleOtherSubType,
  } = useStudySelection();

  const [mainTab, setMainTab] = useState<MainTab>('study');
  const [reviewSubTab, setReviewSubTab] = useState<'weak' | 'starred'>('weak');
  const [listShortcut, setListShortcut] = useState<{
    domain?: DomainType;
    group?: string | null;
  }>({});
  const [screen, setScreen] = useState<MobileScreen>('tabs');
  const [quizSettings, setQuizSettings] = useState<QuizSettings>(() => loadQuizSettings());
  const [activeQuiz, setActiveQuiz] = useState<ActiveMobileQuiz | null>(null);
  const [lastSummary, setLastSummary] = useState<{
    summary: SessionSummary;
    label: string;
  } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const sessionCounterRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string, ms = 2200) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, ms);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Android hardware back button handling
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listenerPromise = CapApp.addListener('backButton', () => {
      if (screen === 'quiz' || screen === 'results') {
        setScreen('tabs');
      } else if (mainTab !== 'study') {
        setMainTab('study');
      } else {
        void CapApp.exitApp();
      }
    });
    return () => {
      void listenerPromise.then((h) => h.remove());
    };
  }, [mainTab, screen]);

  const handleChangeSettings = useCallback((next: QuizSettings) => {
    setQuizSettings(next);
    saveQuizSettings(next);
  }, []);

  const handleToggleStar = useCallback(
    (item: StudyItem) => {
      const nextStarred = !item.starred;
      setLocalStarred(item.id, nextStarred);
      if (user) {
        void updateItemStarred(item.id, nextStarred).catch(() => {});
      }
      showToast(
        nextStarred
          ? `⭐ Đã lưu "${item.prompt}" để xem lại`
          : `Đã bỏ đánh dấu "${item.prompt}"`,
        1500,
      );
    },
    [setLocalStarred, showToast, user],
  );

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
        limitEnabled: quizSettings.limitEnabled,
        maxQuestions: quizSettings.maxQuestions,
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
      setScreen('quiz');
    },
    [
      items,
      quizSettings.direction,
      quizSettings.displayMode,
      quizSettings.limitEnabled,
      quizSettings.maxQuestions,
      showToast,
    ],
  );

  const handleQuizFinish = useCallback(
    (summary: SessionSummary) => {
      setLastSummary({
        summary,
        label: activeQuiz?.label ?? 'Trắc nghiệm A/B/C/D',
      });
      setScreen('results');
    },
    [activeQuiz],
  );

  const handleRetrySameDeck = useCallback(() => {
    if (!activeQuiz) {
      setScreen('tabs');
      return;
    }
    const hydrated = activeQuiz.sourceItemIds
      .map((id) => itemMap.get(id))
      .filter((it): it is StudyItem => Boolean(it));
    if (hydrated.length === 0) {
      setScreen('tabs');
      return;
    }
    handleStartQuiz(hydrated, activeQuiz.label, activeQuiz.direction);
  }, [activeQuiz, handleStartQuiz, itemMap]);

  const handleRetryWrongItems = useCallback(
    (wrongItems: StudyItem[]) => {
      handleStartQuiz(
        wrongItems,
        `🔥 Ôn lại (${wrongItems.length} từ sai)`,
        activeQuiz?.direction ?? quizSettings.direction,
      );
    },
    [activeQuiz, handleStartQuiz, quizSettings.direction],
  );

  const handleRetryStarredItems = useCallback(
    (starredItems: StudyItem[]) => {
      handleStartQuiz(
        starredItems,
        `⭐ Ôn từ đánh dấu (${starredItems.length} từ)`,
        activeQuiz?.direction ?? quizSettings.direction,
      );
    },
    [activeQuiz, handleStartQuiz, quizSettings.direction],
  );

  const reviewBadgeCount = stats.weakTotal + stats.starredTotal;

  return (
    <div className="safe-top flex min-h-dvh flex-col bg-bg text-ink">
      {/* Compact Header when on tabs */}
      {screen === 'tabs' && (
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[#262f42] bg-bg/95 px-4 py-3 backdrop-blur">
          <div className="flex items-center gap-2 text-base font-semibold">
            <span aria-hidden="true">🈷</span>
            <span>Nihongo Study</span>
          </div>
          <span className="rounded-full border border-[#2e3a54] bg-panel-2 px-2.5 py-0.5 text-[11px] text-muted">
            {dataLoading ? 'Đang tải…' : `${stats.total} mục`}
          </span>
        </header>
      )}

      <main className="mx-auto w-full max-w-lg flex-1 px-4 pt-4">
        {screen === 'tabs' && mainTab === 'study' && (
          <MobileHomeScreen
            items={items}
            stats={stats}
            loading={dataLoading}
            dataError={dataError}
            quizSettings={quizSettings}
            selection={selection}
            onSetActiveTab={setActiveTab}
            onToggleGroup={toggleGroup}
            onSetDomainGroups={setDomainGroups}
            onPruneInvalidGroups={pruneInvalidGroups}
            onToggleGrammarSubType={toggleGrammarSubType}
            onToggleOtherSubType={toggleOtherSubType}
            onChangeQuizSettings={handleChangeSettings}
            onStartQuiz={handleStartQuiz}
            onOpenReviewTab={(sub) => {
              setReviewSubTab(sub);
              setMainTab('review');
            }}
            onInspectSelectedList={(domain, group) => {
              setListShortcut({ domain, group: group ?? null });
              setMainTab('lists');
            }}
          />
        )}

        {screen === 'tabs' && mainTab === 'review' && (
          <MobileWeakScreen
            items={items}
            stats={stats}
            initialSubTab={reviewSubTab}
            onToggleStar={handleToggleStar}
            onStartQuiz={(list, label) =>
              handleStartQuiz(list, label, 'prompt_to_meaning')
            }
          />
        )}

        {screen === 'tabs' && mainTab === 'lists' && (
          <MobileListScreen
            items={items}
            stats={stats}
            initialDomain={listShortcut.domain}
            initialGroup={listShortcut.group}
            canWriteFirestore={Boolean(user)}
            onToggleStar={handleToggleStar}
            onSaveLocalItemEdit={setLocalItemEdit}
            onSaveLocalGroupTitle={setLocalGroupTitle}
            onStartQuiz={(list, label) => handleStartQuiz(list, label)}
            onNotify={showToast}
          />
        )}

        {screen === 'tabs' && mainTab === 'settings' && (
          <MobileSettingsScreen
            quizSettings={quizSettings}
            stats={stats}
            localOverrideCount={localOverrideCount}
            onChangeQuizSettings={handleChangeSettings}
            onResetLocalWeak={() => {
              clearLocalWeakOverlay();
              showToast('Đã khôi phục dữ liệu cục bộ theo Firebase.');
            }}
          />
        )}

        {screen === 'quiz' && activeQuiz && (
          <MobileQuizScreen
            key={activeQuiz.sessionId}
            questions={activeQuiz.questions}
            sessionLabel={activeQuiz.label}
            settings={quizSettings}
            itemMap={itemMap}
            canWriteFirestore={Boolean(user)}
            onRecordLocalWeak={setLocalWeakScore}
            onToggleStar={handleToggleStar}
            onFinish={handleQuizFinish}
            onAbort={() => setScreen('tabs')}
          />
        )}

        {screen === 'results' && lastSummary && (
          <MobileResultsScreen
            summary={lastSummary.summary}
            sessionLabel={lastSummary.label}
            itemMap={itemMap}
            onToggleStar={handleToggleStar}
            onRetrySameDeck={handleRetrySameDeck}
            onRetryWrongItems={handleRetryWrongItems}
            onRetryStarredItems={handleRetryStarredItems}
            onGoHome={() => setScreen('tabs')}
            onNotify={showToast}
          />
        )}
      </main>

      {/* Bottom Navigation Bar (4 tabs, safe-area padded) */}
      {screen === 'tabs' && (
        <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-[#262f42] bg-panel/95 backdrop-blur">
          <div className="mx-auto grid max-w-lg grid-cols-4">
            <button
              type="button"
              onClick={() => setMainTab('study')}
              className={`flex flex-col items-center justify-center py-2.5 text-[11px] font-medium ${
                mainTab === 'study' ? 'text-accent' : 'text-muted'
              }`}
            >
              <span className="text-base leading-none">📚</span>
              <span className="mt-1">Học bài</span>
            </button>

            <button
              type="button"
              onClick={() => setMainTab('review')}
              className={`relative flex flex-col items-center justify-center py-2.5 text-[11px] font-medium ${
                mainTab === 'review' ? 'text-bad' : 'text-muted'
              }`}
            >
              <span className="text-base leading-none">🔥</span>
              <span className="mt-1">Ôn tập</span>
              {reviewBadgeCount > 0 && (
                <span className="absolute right-[18%] top-1.5 rounded-full bg-bad px-1.5 text-[10px] font-bold text-white">
                  {reviewBadgeCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setListShortcut({ domain: selection.activeTab, group: null });
                setMainTab('lists');
              }}
              className={`flex flex-col items-center justify-center py-2.5 text-[11px] font-medium ${
                mainTab === 'lists' ? 'text-accent' : 'text-muted'
              }`}
            >
              <span className="text-base leading-none">📋</span>
              <span className="mt-1">Danh sách</span>
            </button>

            <button
              type="button"
              onClick={() => setMainTab('settings')}
              className={`flex flex-col items-center justify-center py-2.5 text-[11px] font-medium ${
                mainTab === 'settings' ? 'text-accent' : 'text-muted'
              }`}
            >
              <span className="text-base leading-none">⚙️</span>
              <span className="mt-1">Cài đặt</span>
            </button>
          </div>
        </nav>
      )}

      {/* Toast */}
      {toastMsg && (
        <div
          role="status"
          className="fixed left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-lg border border-[#3a4763] bg-[#262f42] px-4 py-2 text-xs text-ink shadow-xl"
          style={{ bottom: 'calc(76px + env(safe-area-inset-bottom, 0px))' }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
