import { useEffect, useState, type FormEvent } from 'react';
import {
  DOMAIN_SUBTYPES,
  type StudyItem,
  type StudyItemContentPatch,
  type SubType,
} from '../../types/study';
import {
  formatFirestoreError,
  updateStudyItemContent,
} from '../../services/firestoreService';
import { DOMAIN_LABELS, SUBTYPE_LABELS } from './labels';

interface QuickEditModalProps {
  item: StudyItem | null;
  canWrite: boolean;
  onClose: () => void;
  onSaved: (updatedPrompt: string) => void;
}

export function QuickEditModal({
  item,
  canWrite,
  onClose,
  onSaved,
}: QuickEditModalProps) {
  const [prompt, setPrompt] = useState('');
  const [kana, setKana] = useState('');
  const [romajiText, setRomajiText] = useState('');
  const [meaning, setMeaning] = useState('');
  const [subType, setSubType] = useState<SubType>('other');
  const [groupTitle, setGroupTitle] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setPrompt(item.prompt);
    setKana(item.kana ?? '');
    setRomajiText(item.romaji.join(', '));
    setMeaning(item.meaning);
    setSubType(item.subType);
    setGroupTitle(item.groupTitle);
    setNote(item.note ?? '');
    setError(null);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [item, saving, onClose]);

  if (!item) return null;

  const allowedSubTypes = DOMAIN_SUBTYPES[item.domain];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canWrite) {
      setError('Bạn cần đăng nhập Google để lưu thay đổi.');
      return;
    }

    const cleanPrompt = prompt.trim();
    const cleanMeaning = meaning.trim();
    const cleanGroupTitle = groupTitle.trim();
    const parsedRomaji = romajiText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (!cleanPrompt) {
      setError('Trường Prompt không được để trống.');
      return;
    }
    if (!cleanMeaning) {
      setError('Trường Nghĩa / Công thức không được để trống.');
      return;
    }
    if (!cleanGroupTitle) {
      setError('Tên bài / nhóm không được để trống.');
      return;
    }
    if (item.domain === 'vocab' && parsedRomaji.length === 0) {
      setError('Từ vựng cần ít nhất 1 cách gõ Romaji (ngăn cách bằng dấu phẩy).');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const patch: StudyItemContentPatch = {
        prompt: cleanPrompt,
        kana: kana.trim() || undefined,
        romaji: parsedRomaji,
        meaning: cleanMeaning,
        subType,
        groupTitle: cleanGroupTitle,
        note: note.trim() || undefined,
      };
      await updateStudyItemContent(item.id, patch);
      onSaved(cleanPrompt);
      onClose();
    } catch (err) {
      setError(formatFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="w-full max-w-xl rounded-card border border-[#2e3a54] bg-panel p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-ink">Sửa nhanh (Quick Edit)</h3>
            <p className="mt-0.5 text-xs text-muted">
              {DOMAIN_LABELS[item.domain]} · Nhóm <code className="text-ink">{item.group}</code> ·
              weakScore: <strong className="text-ink">{item.weakScore}</strong> (được giữ nguyên)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-md px-2 py-1 text-xs text-muted hover:bg-panel-2 hover:text-ink"
          >
            Esc
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">
                Prompt (Kanji / Mẫu câu / Quy tắc) *
              </label>
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted">
                Kana (Hiragana / Katakana)
              </label>
              <input
                type="text"
                value={kana}
                onChange={(e) => setKana(e.target.value)}
                className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">
                Romaji (phân tách bằng dấu phẩy){item.domain === 'vocab' ? ' *' : ''}
              </label>
              <input
                type="text"
                value={romajiText}
                onChange={(e) => setRomajiText(e.target.value)}
                placeholder="vd: housou, tsutsumimasu"
                className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 font-mono text-sm text-ink outline-none focus:border-accent"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted">Phân loại (subType)</label>
              <select
                value={subType}
                onChange={(e) => setSubType(e.target.value as SubType)}
                className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
              >
                {allowedSubTypes.map((st) => (
                  <option key={st} value={st}>
                    {SUBTYPE_LABELS[st]} ({st})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted">
              Nghĩa tiếng Việt / Công thức chia *
            </label>
            <input
              type="text"
              value={meaning}
              onChange={(e) => setMeaning(e.target.value)}
              className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Tên bài / nhóm *</label>
            <input
              type="text"
              value={groupTitle}
              onChange={(e) => setGroupTitle(e.target.value)}
              className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted">
              Ghi chú (Hán Việt, mẹo nhớ, ví dụ)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
            />
          </div>

          {!canWrite && (
            <p className="text-xs text-warn">
              Hãy đăng nhập Google trước khi lưu thay đổi lên Firestore.
            </p>
          )}

          {error && (
            <div className="rounded-lg border border-bad bg-[#3a2430] px-3 py-2 text-xs text-ink">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-[#2e3a54] bg-panel-2 px-4 py-2 text-sm text-ink transition hover:border-accent disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving || !canWrite}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {saving ? 'Đang lưu…' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
