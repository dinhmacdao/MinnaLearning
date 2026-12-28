import type { User } from 'firebase/auth';

interface AuthButtonProps {
  user: User | null;
  loading: boolean;
  actionPending: boolean;
  onSignIn: () => void;
  onLogout: () => void;
}

export function AuthButton({
  user,
  loading,
  actionPending,
  onSignIn,
  onLogout,
}: AuthButtonProps) {
  if (loading) {
    return (
      <span className="inline-flex items-center rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-1.5 text-xs text-muted">
        Đang kiểm tra đăng nhập…
      </span>
    );
  }

  if (!user) {
    return (
      <button
        type="button"
        onClick={onSignIn}
        disabled={actionPending}
        className="inline-flex items-center gap-2 rounded-lg bg-accent px-3.5 py-1.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span>{actionPending ? 'Đang mở Google…' : 'Đăng nhập Google'}</span>
      </button>
    );
  }

  return (
    <div className="flex items-center gap-2.5">
      <div className="flex items-center gap-2 rounded-lg border border-[#2e3a54] bg-panel-2 px-2.5 py-1">
        {user.photoURL ? (
          <img
            src={user.photoURL}
            alt={user.displayName ?? 'Avatar'}
            referrerPolicy="no-referrer"
            className="h-6 w-6 rounded-full object-cover"
          />
        ) : (
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent/20 text-xs font-semibold text-accent">
            {(user.displayName ?? user.email ?? 'U').slice(0, 1).toUpperCase()}
          </span>
        )}
        <span className="max-w-[160px] truncate text-sm text-ink">
          {user.displayName ?? user.email}
        </span>
      </div>
      <button
        type="button"
        onClick={onLogout}
        disabled={actionPending}
        className="rounded-lg border border-[#2e3a54] bg-transparent px-3 py-1.5 text-xs font-medium text-muted transition hover:border-bad hover:text-bad disabled:cursor-not-allowed disabled:opacity-50"
      >
        Đăng xuất
      </button>
    </div>
  );
}
