import { useCallback, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { FirebaseError } from 'firebase/app';
import { auth, googleProvider } from '../config/firebase';

export interface UseAuthResult {
  user: User | null;
  loading: boolean;
  actionPending: boolean;
  error: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
}

function formatAuthError(err: unknown): string {
  if (err instanceof FirebaseError) {
    switch (err.code) {
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
        return 'Cửa sổ đăng nhập Google đã được đóng trước khi hoàn tất.';
      case 'auth/popup-blocked':
        return 'Trình duyệt đang chặn cửa sổ bật lên (popup). Hãy cho phép popup và thử lại.';
      case 'auth/unauthorized-domain':
        return 'Tên miền hiện tại chưa được cấp phép trong Firebase Authentication → Authorized domains.';
      case 'auth/network-request-failed':
        return 'Không thể kết nối mạng tới máy chủ Firebase Authentication.';
      case 'auth/operation-not-allowed':
        return 'Đăng nhập Google chưa được bật trong Firebase Console → Authentication → Sign-in method.';
      case 'auth/configuration-not-found':
        return 'Firebase Authentication chưa được kích hoạt cho dự án này. Hãy mở Firebase Console → Build → Authentication → Get started và bật Google Sign-In.';
      default:
        return `Lỗi đăng nhập (${err.code}): ${err.message}`;
    }
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'Đã xảy ra lỗi không xác định khi xác thực.';
}

export function useAuth(): UseAuthResult {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionPending, setActionPending] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        setUser(nextUser);
        setLoading(false);
      },
      (err) => {
        setError(formatAuthError(err));
        setLoading(false);
      },
    );
    return unsubscribe;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setError(null);
    setActionPending(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      // Ignore silent cancellation if user intentionally closed popup, still inform gently
      setError(formatAuthError(err));
    } finally {
      setActionPending(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setError(null);
    setActionPending(true);
    try {
      await signOut(auth);
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setActionPending(false);
    }
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    user,
    loading,
    actionPending,
    error,
    signInWithGoogle,
    logout,
    clearError,
  };
}
