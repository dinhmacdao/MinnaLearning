import { useEffect, useState, type FormEvent } from 'react';
import type { StudyItem } from '../../types/study';
import {
  deleteStudyItem,
  formatFirestoreError,
} from '../../services/firestoreService';

interface SafeDeleteModalProps {
  item: StudyItem | null;
  canWrite: boolean;
  onClose: () => void;
  onDeleted: (deletedPrompt: string) => void;
}

export function SafeDeleteModal({
  item,
  canWrite,
  onClose,
  onDeleted,
}: SafeDeleteModalProps) {
  const [confirmInput, setConfirmInput] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setConfirmInput('');
    setError(null);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [item, deleting, onClose]);

  if (!item) return null;

  const isMatched = confirmInput.trim() === item.prompt.trim();

  const handleConfirmDelete = async (e: FormEvent) => {
    e.preventDefault();
    if (!canWrite || !isMatched) return;

    setError(null);
    setDeleting(true);
    try {
      await deleteStudyItem(item.id);
      onDeleted(item.prompt);
      onClose();
    } catch (err) {
      setError(formatFirestoreError(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!deleting) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-card border border-bad/60 bg-panel p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-base font-semibold text-bad">Xác nhận xóa vĩnh viễn</h3>
        <p className="mt-1.5 text-sm text-muted">
          Hành động này sẽ xóa mục khỏi Firestore và không thể hoàn tác.
        </p>

        <div className="mt-3 rounded-lg border border-[#2e3a54] bg-panel-2 p-3">
          <div className="text-base font-semibold text-ink">{item.prompt}</div>
          {item.kana && <div className="text-xs text-muted">{item.kana}</div>}
          <div className="mt-1 text-sm text-ink/90">{item.meaning}</div>
          <div className="mt-1 text-xs text-muted">{item.groupTitle}</div>
        </div>

        <form onSubmit={handleConfirmDelete} className="mt-4 space-y-3">
          <div>
            <label className="mb-1.5 block text-xs text-muted">
              Nhập chính xác tên từ{' '}
              <code className="rounded bg-bg px-1.5 py-0.5 text-ink">{item.prompt}</code> để mở
              khóa nút Xóa:
            </label>
            <input
              type="text"
              autoFocus
              value={confirmInput}
              onChange={(e) => setConfirmInput(e.target.value)}
              placeholder={item.prompt}
              className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-bad"
            />
          </div>

          {!canWrite && (
            <p className="text-xs text-warn">
              Hãy đăng nhập Google trước khi xóa dữ liệu trên Firestore.
            </p>
          )}

          {error && (
            <div className="rounded-lg border border-bad bg-[#3a2430] px-3 py-2 text-xs text-ink">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={deleting}
              className="rounded-lg border border-[#2e3a54] bg-panel-2 px-4 py-2 text-sm text-ink transition hover:border-accent disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={!isMatched || !canWrite || deleting}
              className="rounded-lg bg-bad px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {deleting ? 'Đang xóa…' : 'Xóa vĩnh viễn'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
