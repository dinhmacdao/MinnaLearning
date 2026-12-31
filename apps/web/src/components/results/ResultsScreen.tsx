import { useMemo, useState } from 'react';
import type { SessionSummary, StudyItem } from '@nihongo/shared';
import { QuickEditModal } from '../data/QuickEditModal';

interface ResultsScreenProps {
  summary: SessionSummary;
  sessionLabel: string;
  itemMap: ReadonlyMap<string, StudyItem>;
  canWrite: boolean;
  onToggleStar: (item: StudyItem) => void;
  onRetrySameDeck: () => void;
  onRetryWrongItems: (wrongItems: StudyItem[]) => void;
  onRetryStarredItems: (starredItems: StudyItem[]) => void;
  onGoHome: () => void;
  onNotify: (message: string) => void;
}

function formatCopyLine(item: StudyItem): string {
  const readingParts: string[] = [];
  if (item.kana) readingParts.push(item.kana);
  if (item.romaji.length > 0) readingParts.push(item.romaji[0]);
  const reading = readingParts.length > 0 ? ` (${readingParts.join(' / ')})` : '';
  return `${item.prompt}${reading} — ${item.meaning}`;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(1, Math.round(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return min > 0 ? `${min}p ${sec}s` : `${sec}s`;
}

export function ResultsScreen({
  summary,
  sessionLabel,
  itemMap,
  canWrite,
  onToggleStar,
  onRetrySameDeck,
  onRetryWrongItems,
  onRetryStarredItems,
  onGoHome,
  onNotify,
}: ResultsScreenProps) {
  const [editingItem, setEditingItem] = useState<StudyItem | null>(null);

  // Deduplicate unknown items by id and hydrate latest content from Firestore live map
  const unknownItems = useMemo(() => {
    const seen = new Set<string>();
    const list: StudyItem[] = [];
    for (const raw of summary.unknownItems) {
      if (seen.has(raw.id)) continue;
      seen.add(raw.id);
      list.push(itemMap.get(raw.id) ?? raw);
    }
    return list;
  }, [summary.unknownItems, itemMap]);

  const starredSessionItems = useMemo(() => {
    const seen = new Set<string>();
    const list: StudyItem[] = [];
    for (const raw of summary.starredItems ?? []) {
      if (seen.has(raw.id)) continue;
      seen.add(raw.id);
      const live = itemMap.get(raw.id) ?? raw;
      if (live.starred) list.push(live);
    }
    return list;
  }, [summary.starredItems, itemMap]);

  const accuracyPct =
    summary.total > 0 ? Math.round((summary.correctCount / summary.total) * 100) : 0;

  const copyText = async (text: string, successMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(successMsg);
    } catch {
      onNotify('Trình duyệt không cho phép copy tự động.');
    }
  };

  const handleCopyOne = (item: StudyItem) => {
    void copyText(formatCopyLine(item), `Đã copy "${item.prompt}"`);
  };

  const handleCopyAll = () => {
    if (unknownItems.length === 0) return;
    const allLines = unknownItems.map(formatCopyLine).join('\n');
    void copyText(allLines, `Đã copy ${unknownItems.length} từ chưa thuộc`);
  };

  return (
    <div className="mx-auto max-w-[860px] space-y-5">
      <section className="rounded-card border border-[#262f42] bg-panel p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Kết quả phiên học ({summary.mode === 'quiz' ? 'Trắc nghiệm A/B/C/D' : 'Rơi từ'})
            </h2>
            <p className="mt-0.5 text-sm text-ink">{sessionLabel}</p>
          </div>
          <span className="rounded-full border border-[#2e3a54] bg-panel-2 px-3 py-1 text-xs text-muted">
            Chính xác: <strong className="text-ink">{accuracyPct}%</strong> · Thời gian:{' '}
            <strong className="text-ink">
              {formatDuration(summary.finishedAt - summary.startedAt)}
            </strong>
          </span>
        </div>

        {/* 3 Stat Tiles */}
        <div className="mb-5 grid grid-cols-3 gap-3">
          <div className="rounded-lg border border-[#2e3a54] bg-panel-2 p-3.5 text-center">
            <div className="text-3xl font-bold text-ink">{summary.total}</div>
            <div className="mt-1 text-xs text-muted">Tổng số câu</div>
          </div>
          <div className="rounded-lg border border-[#2e3a54] bg-panel-2 p-3.5 text-center">
            <div className="text-3xl font-bold text-ok">{summary.correctCount}</div>
            <div className="mt-1 text-xs text-muted">Trả lời đúng</div>
          </div>
          <div className="rounded-lg border border-[#2e3a54] bg-panel-2 p-3.5 text-center">
            <div className="text-3xl font-bold text-bad">{unknownItems.length}</div>
            <div className="mt-1 text-xs text-muted">Chưa thuộc</div>
          </div>
        </div>

        {/* Starred in Session Section */}
        {starredSessionItems.length > 0 && (
          <div className="mb-5 rounded-lg border border-warn/40 bg-warn/5 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-warn">
                ⭐ Từ đã đánh dấu trong phiên ({starredSessionItems.length})
              </h3>
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    starredSessionItems.map(formatCopyLine).join('\n'),
                    `Đã copy ${starredSessionItems.length} từ đánh dấu`,
                  )
                }
                className="rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-1.5 text-xs font-medium text-ink transition hover:border-warn"
              >
                ⧉ Copy tất cả
              </button>
            </div>
            <ul className="space-y-2">
              {starredSessionItems.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warn/30 bg-panel-2 px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-lg font-semibold text-ink">{item.prompt}</span>
                      {item.kana && <span className="text-sm text-ok">{item.kana}</span>}
                      {item.romaji.length > 0 && (
                        <span className="font-mono text-xs text-muted">
                          [{item.romaji.join(', ')}]
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-sm text-ink/90">{item.meaning}</div>
                    {item.note && <div className="mt-0.5 text-xs text-muted">{item.note}</div>}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleStar(item)}
                      className="rounded-md border border-warn/60 bg-warn/15 px-2.5 py-1.5 text-xs text-warn"
                    >
                      ★
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyOne(item)}
                      className="rounded-md border border-[#2e3a54] bg-panel px-2.5 py-1.5 text-xs text-ink transition hover:border-accent"
                    >
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingItem(item)}
                      className="rounded-md border border-[#2e3a54] bg-panel px-2.5 py-1.5 text-xs text-accent transition hover:border-accent"
                    >
                      Sửa nhanh
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Wrong / Unknown List */}
        {unknownItems.length === 0 ? (
          <div className="rounded-lg border border-ok/35 bg-ok/10 px-4 py-4 text-center text-base font-medium text-ok">
            🎉 Tất cả các mục trong phiên đều đã trả lời đúng!
          </div>
        ) : (
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">
                Danh sách từ vừa sai ({unknownItems.length})
              </h3>
              <button
                type="button"
                onClick={handleCopyAll}
                className="rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-1.5 text-xs font-medium text-ink transition hover:border-accent"
              >
                ⧉ Copy tất cả
              </button>
            </div>

            <ul className="space-y-2">
              {unknownItems.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#2e3a54] bg-panel-2 px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-lg font-semibold text-ink">{item.prompt}</span>
                      {item.kana && <span className="text-sm text-ok">{item.kana}</span>}
                      {item.romaji.length > 0 && (
                        <span className="font-mono text-xs text-muted">
                          [{item.romaji.join(', ')}]
                        </span>
                      )}
                      <span className="rounded-full bg-bad/20 px-2 py-0.5 text-[11px] font-semibold text-bad">
                        weakScore: {item.weakScore}
                      </span>
                    </div>
                    <div className="mt-0.5 text-sm text-ink/90">{item.meaning}</div>
                    {item.note && (
                      <div className="mt-0.5 text-xs text-muted">{item.note}</div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleStar(item)}
                      title={item.starred ? 'Bỏ đánh dấu sao' : 'Đánh dấu sao xem lại'}
                      className={`rounded-md border px-2.5 py-1.5 text-xs transition ${
                        item.starred
                          ? 'border-warn/60 bg-warn/15 text-warn'
                          : 'border-[#2e3a54] bg-panel text-muted hover:border-warn hover:text-warn'
                      }`}
                    >
                      {item.starred ? '★' : '☆'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyOne(item)}
                      className="rounded-md border border-[#2e3a54] bg-panel px-2.5 py-1.5 text-xs text-ink transition hover:border-accent"
                    >
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingItem(item)}
                      className="rounded-md border border-[#2e3a54] bg-panel px-2.5 py-1.5 text-xs text-accent transition hover:border-accent"
                    >
                      Sửa nhanh
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Bottom Actions */}
        <div className="mt-6 flex flex-wrap gap-2.5">
          {unknownItems.length > 0 && (
            <button
              type="button"
              onClick={() => onRetryWrongItems(unknownItems)}
              className="rounded-lg bg-bad px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
            >
              🔥 Ôn lại {unknownItems.length} từ vừa sai
            </button>
          )}
          {starredSessionItems.length > 0 && (
            <button
              type="button"
              onClick={() => onRetryStarredItems(starredSessionItems)}
              className="rounded-lg bg-warn px-4 py-2.5 text-sm font-semibold text-[#10141c] transition hover:brightness-110"
            >
              ⭐ Ôn lại {starredSessionItems.length} từ đánh dấu
            </button>
          )}
          <button
            type="button"
            onClick={onRetrySameDeck}
            className="rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
          >
            ▶ Học phiên khác (cùng bộ bài)
          </button>
          <button
            type="button"
            onClick={onGoHome}
            className="rounded-lg border border-[#2e3a54] bg-panel-2 px-4 py-2.5 text-sm font-medium text-ink transition hover:border-accent"
          >
            ← Về màn hình chính
          </button>
        </div>
      </section>

      <QuickEditModal
        item={editingItem}
        canWrite={canWrite}
        onClose={() => setEditingItem(null)}
        onSaved={(updatedPrompt) =>
          onNotify(`Đã cập nhật "${updatedPrompt}" trên Firestore.`)
        }
      />
    </div>
  );
}
