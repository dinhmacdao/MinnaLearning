import { useMemo } from 'react';
import type { SessionSummary, StudyItem } from '@nihongo/shared';

interface MobileResultsScreenProps {
  summary: SessionSummary;
  sessionLabel: string;
  itemMap: ReadonlyMap<string, StudyItem>;
  onToggleStar: (item: StudyItem) => void;
  onRetrySameDeck: () => void;
  onRetryWrongItems: (wrongItems: StudyItem[]) => void;
  onRetryStarredItems: (starredItems: StudyItem[]) => void;
  onGoHome: () => void;
  onNotify: (msg: string) => void;
}

function formatCopyLine(item: StudyItem): string {
  const reading = item.kana ? ` (${item.kana})` : '';
  return `${item.prompt}${reading} — ${item.meaning}`;
}

export function MobileResultsScreen({
  summary,
  sessionLabel,
  itemMap,
  onToggleStar,
  onRetrySameDeck,
  onRetryWrongItems,
  onRetryStarredItems,
  onGoHome,
  onNotify,
}: MobileResultsScreenProps) {
  const unknownItems = useMemo(() => {
    const seen = new Set<string>();
    const out: StudyItem[] = [];
    for (const raw of summary.unknownItems) {
      if (seen.has(raw.id)) continue;
      seen.add(raw.id);
      out.push(itemMap.get(raw.id) ?? raw);
    }
    return out;
  }, [summary.unknownItems, itemMap]);

  const starredSessionItems = useMemo(() => {
    const seen = new Set<string>();
    const out: StudyItem[] = [];
    for (const raw of summary.starredItems ?? []) {
      if (seen.has(raw.id)) continue;
      seen.add(raw.id);
      const live = itemMap.get(raw.id) ?? raw;
      if (live.starred) out.push(live);
    }
    return out;
  }, [summary.starredItems, itemMap]);

  const accuracyPct =
    summary.total > 0 ? Math.round((summary.correctCount / summary.total) * 100) : 0;

  const copyList = async (list: StudyItem[], label: string) => {
    if (list.length === 0) return;
    try {
      await navigator.clipboard.writeText(list.map(formatCopyLine).join('\n'));
      onNotify(`Đã copy ${list.length} ${label}`);
    } catch {
      onNotify('Không thể copy trên thiết bị này.');
    }
  };

  return (
    <div className="flex flex-col gap-4 pb-10">
      <section className="rounded-card border border-[#262f42] bg-panel p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">
              Kết quả phiên học
            </div>
            <div className="mt-0.5 text-sm font-medium text-ink">{sessionLabel}</div>
          </div>
          <span className="rounded-full bg-panel-2 px-3 py-1 text-xs font-semibold text-accent">
            {accuracyPct}%
          </span>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-lg bg-panel-2 p-3 text-center">
            <div className="text-2xl font-bold text-ink">{summary.total}</div>
            <div className="text-[11px] text-muted">Tổng</div>
          </div>
          <div className="rounded-lg bg-panel-2 p-3 text-center">
            <div className="text-2xl font-bold text-ok">{summary.correctCount}</div>
            <div className="text-[11px] text-muted">Đúng</div>
          </div>
          <div className="rounded-lg bg-panel-2 p-3 text-center">
            <div className="text-2xl font-bold text-bad">{unknownItems.length}</div>
            <div className="text-[11px] text-muted">Sai</div>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2">
          {unknownItems.length > 0 && (
            <button
              type="button"
              onClick={() => onRetryWrongItems(unknownItems)}
              className="w-full rounded-xl bg-bad py-3 text-sm font-semibold text-white active:scale-[0.98]"
            >
              🔥 Ôn lại {unknownItems.length} từ vừa sai
            </button>
          )}
          {starredSessionItems.length > 0 && (
            <button
              type="button"
              onClick={() => onRetryStarredItems(starredSessionItems)}
              className="w-full rounded-xl bg-warn py-3 text-sm font-semibold text-[#10141c] active:scale-[0.98]"
            >
              ⭐ Ôn lại {starredSessionItems.length} từ đã đánh dấu
            </button>
          )}
          <button
            type="button"
            onClick={onRetrySameDeck}
            className="w-full rounded-xl bg-accent py-3 text-sm font-semibold text-white active:scale-[0.98]"
          >
            ▶ Học lại bộ bài này
          </button>
          <button
            type="button"
            onClick={onGoHome}
            className="w-full rounded-xl border border-[#2e3a54] bg-panel-2 py-3 text-sm font-medium text-ink active:scale-[0.98]"
          >
            ← Về trang chọn bài
          </button>
        </div>
      </section>

      {/* Starred during session */}
      {starredSessionItems.length > 0 && (
        <section className="rounded-card border border-warn/45 bg-panel p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-warn">
              ⭐ Đã đánh dấu trong phiên ({starredSessionItems.length})
            </h3>
            <button
              type="button"
              onClick={() => void copyList(starredSessionItems, 'từ đánh dấu')}
              className="rounded-md border border-[#2e3a54] bg-panel-2 px-2.5 py-1 text-xs text-ink"
            >
              ⧉ Copy tất cả
            </button>
          </div>

          <ul className="space-y-2">
            {starredSessionItems.map((item) => (
              <li
                key={item.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-warn/30 bg-panel-2 px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-base font-semibold text-ink">{item.prompt}</span>
                    {item.kana && <span className="text-xs text-ok">{item.kana}</span>}
                  </div>
                  <div className="mt-0.5 text-sm text-ink/90">{item.meaning}</div>
                  {item.note && <div className="mt-0.5 text-xs text-muted">{item.note}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => onToggleStar(item)}
                  className="shrink-0 rounded-lg border border-warn/60 bg-warn/15 px-2.5 py-1 text-sm text-warn"
                >
                  ★
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {unknownItems.length === 0 ? (
        <div className="rounded-card border border-ok/40 bg-ok/10 p-5 text-center text-sm font-semibold text-ok">
          🎉 Tuyệt vời! Bạn trả lời đúng 100%!
        </div>
      ) : (
        <section className="rounded-card border border-[#262f42] bg-panel p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ink">
              Từ chưa thuộc ({unknownItems.length})
            </h3>
            <button
              type="button"
              onClick={() => void copyList(unknownItems, 'từ chưa thuộc')}
              className="rounded-md border border-[#2e3a54] bg-panel-2 px-2.5 py-1 text-xs text-ink"
            >
              ⧉ Copy tất cả
            </button>
          </div>

          <ul className="space-y-2">
            {unknownItems.map((item) => (
              <li
                key={item.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-[#2e3a54] bg-panel-2 px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-base font-semibold text-ink">{item.prompt}</span>
                    {item.kana && <span className="text-xs text-ok">{item.kana}</span>}
                  </div>
                  <div className="mt-0.5 text-sm text-ink/90">{item.meaning}</div>
                  {item.note && <div className="mt-0.5 text-xs text-muted">{item.note}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => onToggleStar(item)}
                  aria-label={item.starred ? 'Bỏ đánh dấu sao' : 'Đánh dấu sao'}
                  className={`shrink-0 rounded-lg border px-2.5 py-1 text-sm ${
                    item.starred
                      ? 'border-warn/60 bg-warn/15 text-warn'
                      : 'border-[#2e3a54] bg-panel text-muted'
                  }`}
                >
                  {item.starred ? '★' : '☆'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
