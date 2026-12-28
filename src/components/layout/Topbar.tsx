import type { User } from 'firebase/auth';
import type { AppScreen } from '../../types/study';
import { AuthButton } from './AuthButton';

interface TopbarProps {
  activeScreen: AppScreen;
  totalItemsCount: number;
  user: User | null;
  authLoading: boolean;
  authActionPending: boolean;
  onSignIn: () => void;
  onLogout: () => void;
  onOpenData: () => void;
  onGoHome: () => void;
}

export function Topbar({
  activeScreen,
  totalItemsCount,
  user,
  authLoading,
  authActionPending,
  onSignIn,
  onLogout,
  onOpenData,
  onGoHome,
}: TopbarProps) {
  const isDataActive = activeScreen === 'data';

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#262f42] bg-bg/95 px-5 py-2.5 backdrop-blur">
      <button
        type="button"
        onClick={onGoHome}
        className="flex items-center gap-2 text-left text-lg font-semibold tracking-tight text-ink transition hover:text-accent"
      >
        <span aria-hidden="true">🈷</span>
        <span>Nihongo Study</span>
      </button>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenData}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition ${
            isDataActive
              ? 'border-accent bg-[#1c3a6e] font-medium text-ink'
              : 'border-[#2e3a54] bg-panel-2 text-ink hover:border-accent'
          }`}
        >
          <span>Quản lý Data</span>
          <span className="rounded-full bg-bg/70 px-1.5 py-0.5 text-[11px] text-muted">
            {totalItemsCount}
          </span>
        </button>

        <AuthButton
          user={user}
          loading={authLoading}
          actionPending={authActionPending}
          onSignIn={onSignIn}
          onLogout={onLogout}
        />
      </div>
    </header>
  );
}
