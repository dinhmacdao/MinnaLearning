import { useEffect, useState } from 'react';
import {
  firebaseProjectId,
  MAX_QUESTIONS_LIMITS,
  WRONG_DELAY_LIMITS,
  type QuizSettings,
  type StudyDataStats,
} from '@nihongo/shared';

interface MobileSettingsScreenProps {
  quizSettings: QuizSettings;
  stats: StudyDataStats;
  localOverrideCount: number;
  onChangeQuizSettings: (next: QuizSettings) => void;
  onResetLocalWeak: () => void;
}

export function MobileSettingsScreen({
  quizSettings,
  stats,
  localOverrideCount,
  onChangeQuizSettings,
  onResetLocalWeak,
}: MobileSettingsScreenProps) {
  const [delayInput, setDelayInput] = useState(String(quizSettings.wrongDelayMs));
  const [maxQInput, setMaxQInput] = useState(String(quizSettings.maxQuestions));

  useEffect(() => {
    setDelayInput(String(quizSettings.wrongDelayMs));
  }, [quizSettings.wrongDelayMs]);

  useEffect(() => {
    setMaxQInput(String(quizSettings.maxQuestions));
  }, [quizSettings.maxQuestions]);

  const handleDelayChange = (raw: string) => {
    setDelayInput(raw);
    const n = Number(raw);
    if (
      raw.trim() !== '' &&
      Number.isFinite(n) &&
      n >= WRONG_DELAY_LIMITS.min &&
      n <= WRONG_DELAY_LIMITS.max
    ) {
      onChangeQuizSettings({ ...quizSettings, wrongDelayMs: Math.round(n) });
    }
  };

  const handleDelayBlur = () => {
    const n = Number(delayInput);
    if (
      delayInput.trim() === '' ||
      !Number.isFinite(n) ||
      n < WRONG_DELAY_LIMITS.min ||
      n > WRONG_DELAY_LIMITS.max
    ) {
      setDelayInput(String(quizSettings.wrongDelayMs));
    }
  };

  const handleMaxQChange = (raw: string) => {
    setMaxQInput(raw);
    const n = Number(raw);
    if (
      raw.trim() !== '' &&
      Number.isFinite(n) &&
      n >= MAX_QUESTIONS_LIMITS.min &&
      n <= MAX_QUESTIONS_LIMITS.max
    ) {
      onChangeQuizSettings({ ...quizSettings, maxQuestions: Math.round(n) });
    }
  };

  const handleMaxQBlur = () => {
    const n = Number(maxQInput);
    if (maxQInput.trim() === '' || !Number.isFinite(n)) {
      setMaxQInput(String(quizSettings.maxQuestions));
      return;
    }
    const clamped = Math.min(
      MAX_QUESTIONS_LIMITS.max,
      Math.max(MAX_QUESTIONS_LIMITS.min, Math.round(n)),
    );
    setMaxQInput(String(clamped));
    if (clamped !== quizSettings.maxQuestions) {
      onChangeQuizSettings({ ...quizSettings, maxQuestions: clamped });
    }
  };

  return (
    <div className="flex flex-col gap-4 pb-24">
      <section className="rounded-card border border-[#262f42] bg-panel p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">
          Cài đặt Trắc nghiệm
        </h2>

        <div className="space-y-4">
          <div>
            <div className="mb-1.5 text-xs font-medium text-muted">Chế độ hiển thị mặc định</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  onChangeQuizSettings({ ...quizSettings, displayMode: 'kana_kanji' })
                }
                className={`rounded-lg border py-2.5 text-xs font-semibold ${
                  quizSettings.displayMode === 'kana_kanji'
                    ? 'border-accent bg-[#1c3a6e] text-ink'
                    : 'border-[#2e3a54] bg-panel-2 text-muted'
                }`}
              >
                Kana + Kanji
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeQuizSettings({ ...quizSettings, displayMode: 'romaji' })
                }
                className={`rounded-lg border py-2.5 text-xs font-semibold ${
                  quizSettings.displayMode === 'romaji'
                    ? 'border-accent bg-[#1c3a6e] text-ink'
                    : 'border-[#2e3a54] bg-panel-2 text-muted'
                }`}
              >
                Romaji
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="mobile-wrong-delay"
              className="mb-1.5 block text-xs font-medium text-muted"
            >
              Thời gian xem đáp án &amp; ghi chú (ms)
            </label>
            <input
              id="mobile-wrong-delay"
              type="number"
              inputMode="numeric"
              min={WRONG_DELAY_LIMITS.min}
              max={WRONG_DELAY_LIMITS.max}
              step={100}
              value={delayInput}
              onChange={(e) => handleDelayChange(e.target.value)}
              onBlur={handleDelayBlur}
              className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3.5 py-2.5 text-sm text-ink outline-none focus:border-accent"
            />
            <p className="mt-1 text-[11px] text-muted">
              Mặc định 1500ms cho cả câu đúng và câu sai. Chạm vào khung thông tin để chuyển câu
              ngay.
            </p>
          </div>

          <div className="border-t border-[#262f42] pt-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-ink">Giới hạn số từ mỗi phiên</div>
                <div className="text-[11px] text-muted">
                  Tự chọn ngẫu nhiên tối đa N từ khi ôn nhiều bài
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={quizSettings.limitEnabled}
                onClick={() =>
                  onChangeQuizSettings({
                    ...quizSettings,
                    limitEnabled: !quizSettings.limitEnabled,
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                  quizSettings.limitEnabled ? 'bg-accent' : 'bg-[#2e3a54]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                    quizSettings.limitEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {quizSettings.limitEnabled && (
              <div className="mt-2.5 flex items-center gap-2">
                <input
                  type="number"
                  inputMode="numeric"
                  min={MAX_QUESTIONS_LIMITS.min}
                  max={MAX_QUESTIONS_LIMITS.max}
                  value={maxQInput}
                  onChange={(e) => handleMaxQChange(e.target.value)}
                  onBlur={handleMaxQBlur}
                  className="w-28 rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                />
                <span className="text-xs text-muted">từ / phiên (5–500)</span>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="rounded-card border border-[#262f42] bg-panel p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">
          Đồng bộ Firebase Firestore
        </h2>

        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between rounded-lg bg-panel-2 px-3 py-2.5">
            <span className="text-muted">Project ID</span>
            <span className="font-mono font-medium text-ink">{firebaseProjectId}</span>
          </div>
          <div className="flex items-center justify-between rounded-lg bg-panel-2 px-3 py-2.5">
            <span className="text-muted">Bộ nhớ đệm Offline</span>
            <span className="font-medium text-ok">Đang bật (IndexedDB)</span>
          </div>
          <div className="flex items-center justify-between rounded-lg bg-panel-2 px-3 py-2.5">
            <span className="text-muted">Tổng mục đã tải</span>
            <span className="font-semibold text-ink">
              {stats.total} ({stats.byDomain.vocab} TV · {stats.byDomain.grammar} NP ·{' '}
              {stats.byDomain.conjugation} CT · {stats.byDomain.other} Khác)
            </span>
          </div>
          <div className="flex items-center justify-between rounded-lg bg-panel-2 px-3 py-2.5">
            <span className="text-muted">Đánh dấu sao / Chưa thuộc</span>
            <span className="font-semibold text-ink">
              ⭐ {stats.starredTotal} · 🔥 {stats.weakTotal}
            </span>
          </div>
        </div>

        <p className="mt-3 text-[11px] leading-relaxed text-muted">
          Ứng dụng tự tải dữ liệu mới nhất từ Firebase khi có mạng và lưu offline. Các chỉnh sửa
          từ, đổi tên list và dấu sao trên điện thoại được lưu ngay trên thiết bị (và đồng bộ thẳng
          lên Firebase nếu đã đăng nhập).
        </p>

        {localOverrideCount > 0 && (
          <button
            type="button"
            onClick={onResetLocalWeak}
            className="mt-3 w-full rounded-lg border border-[#2e3a54] bg-panel-2 py-2.5 text-xs font-medium text-muted active:border-bad active:text-bad"
          >
            Xóa dữ liệu chỉnh sửa cục bộ ({localOverrideCount} thay đổi) theo Firebase
          </button>
        )}
      </section>
    </div>
  );
}
