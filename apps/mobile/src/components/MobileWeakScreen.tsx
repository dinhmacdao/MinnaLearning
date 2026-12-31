import { useEffect, useMemo, useState } from 'react';
import {
  DOMAIN_LABELS,
  type DomainType,
  type StudyDataStats,
  type StudyItem,
} from '@nihongo/shared';

interface MobileWeakScreenProps {
  items: StudyItem[];
  stats: StudyDataStats;
  initialSubTab?: 'weak' | 'starred';
  onToggleStar: (item: StudyItem) => void;
  onStartQuiz: (sessionItems: StudyItem[], label: string) => void;
}

type DomainFilter = 'all' | DomainType;

export function MobileWeakScreen({
  items,
  stats,
  initialSubTab = 'weak',
  onToggleStar,
  onStartQuiz,
}: MobileWeakScreenProps) {
  const [subTab, setSubTab] = useState<'weak' | 'starred'>(initialSubTab);
  const [filter, setFilter] = useState<DomainFilter>('all');

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const listItems = useMemo(() => {
    return items.filter((it) => {
      const matchesMode = subTab === 'weak' ? it.weakScore > 0 : Boolean(it.starred);
      const matchesDomain = filter === 'all' || it.domain === filter;
      return matchesMode && matchesDomain;
    });
  }, [items, subTab, filter]);

  const counts: Record<DomainFilter, number> =
    subTab === 'weak'
      ? {
          all: stats.weakTotal,
          vocab: stats.weakByDomain.vocab,
          grammar: stats.weakByDomain.grammar,
          conjugation: stats.weakByDomain.conjugation,
          other: stats.weakByDomain.other,
        }
      : {
          all: stats.starredTotal,
          vocab: stats.starredByDomain.vocab,
          grammar: stats.starredByDomain.grammar,
          conjugation: stats.starredByDomain.conjugation,
          other: stats.starredByDomain.other,
        };

  const isStarredMode = subTab === 'starred';

  return (
    <div className="flex flex-col gap-3.5 pb-24">
      {/* Sub-tab switcher: Weak vs Starred */}
      <div className="grid grid-cols-2 gap-1.5 rounded-card border border-[#262f42] bg-panel p-1.5">
        <button
          type="button"
          onClick={() => setSubTab('weak')}
          className={`rounded-lg py-2 text-xs font-semibold transition ${
            subTab === 'weak'
              ? 'bg-bad/25 text-ink ring-1 ring-bad'
              : 'text-muted'
          }`}
        >
          🔥 Chưa thuộc ({stats.weakTotal})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('starred')}
          className={`rounded-lg py-2 text-xs font-semibold transition ${
            subTab === 'starred'
              ? 'bg-warn/25 text-ink ring-1 ring-warn'
              : 'text-muted'
          }`}
        >
          ⭐ Đã đánh dấu ({stats.starredTotal})
        </button>
      </div>

      {/* Action Banner */}
      <section
        className={`rounded-card border p-4 ${
          isStarredMode
            ? 'border-warn/45 bg-gradient-to-br from-[#2c2516] to-panel'
            : 'border-bad/45 bg-gradient-to-br from-[#2b1a24] to-panel'
        }`}
      >
        <h2 className="text-base font-semibold text-ink">
          {isStarredMode
            ? `⭐ Sổ từ đánh dấu (${stats.starredTotal})`
            : `🔥 Sổ từ chưa thuộc (${stats.weakTotal})`}
        </h2>
        <p className="mt-1 text-xs text-muted">
          {isStarredMode
            ? 'Các từ bạn gắn dấu sao (★) trong lúc học để xem lại hoặc ôn riêng.'
            : 'Từ trả lời sai tự động tăng độ yếu (+2, tối đa 3) và giảm (-1) khi bạn trả lời đúng.'}
        </p>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {(['all', 'vocab', 'grammar', 'conjugation', 'other'] as const).map((key) => {
            const active = filter === key;
            const label =
              key === 'all'
                ? 'Tất cả'
                : key === 'vocab'
                  ? 'Từ vựng'
                  : key === 'grammar'
                    ? 'Ngữ pháp'
                    : key === 'conjugation'
                      ? 'Chia thì'
                      : 'Khác';
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? isStarredMode
                      ? 'border-warn bg-warn/25 text-ink'
                      : 'border-bad bg-bad/25 text-ink'
                    : 'border-[#2e3a54] bg-panel-2 text-muted'
                }`}
              >
                {label} ({counts[key]})
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={listItems.length === 0}
          onClick={() => {
            const scope = filter === 'all' ? 'Tất cả' : DOMAIN_LABELS[filter];
            const prefix = isStarredMode ? '⭐ Ôn từ đánh dấu' : '🔥 Ôn từ yếu';
            onStartQuiz(listItems, `${prefix} (${scope})`);
          }}
          className={`mt-4 w-full rounded-xl px-4 py-3 text-sm font-semibold text-white transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 ${
            isStarredMode ? 'bg-warn text-[#10141c]' : 'bg-bad'
          }`}
        >
          ▶ Ôn ngay ({listItems.length} từ)
        </button>
      </section>

      {listItems.length === 0 ? (
        <div className="rounded-card border border-[#262f42] bg-panel p-8 text-center">
          <div className="text-2xl">{isStarredMode ? '⭐' : '🎉'}</div>
          <p className="mt-2 text-sm font-medium text-ink">
            {isStarredMode
              ? 'Chưa có từ nào được đánh dấu sao.'
              : 'Không có từ yếu nào trong mục này!'}
          </p>
          <p className="mt-1 text-xs text-muted">
            {isStarredMode
              ? 'Chạm biểu tượng ☆ ở góc câu hỏi trong lúc học A/B/C/D để lưu lại từ cần xem kỹ.'
              : 'Khi bạn làm trắc nghiệm A/B/C/D và chọn sai, từ sẽ tự xuất hiện tại đây.'}
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {listItems.map((item) => (
            <li
              key={item.id}
              className="rounded-card border border-[#262f42] bg-panel px-4 py-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-base font-semibold text-ink">{item.prompt}</div>
                  {item.kana && <div className="text-xs text-ok">{item.kana}</div>}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {item.weakScore > 0 && (
                    <span className="rounded-full bg-bad/20 px-2 py-0.5 text-[11px] font-semibold text-bad">
                      yếu {item.weakScore}/3
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onToggleStar(item)}
                    aria-label={item.starred ? 'Bỏ đánh dấu sao' : 'Đánh dấu sao'}
                    className={`rounded-lg border px-2 py-0.5 text-sm ${
                      item.starred
                        ? 'border-warn/60 bg-warn/15 text-warn'
                        : 'border-[#2e3a54] bg-panel-2 text-muted'
                    }`}
                  >
                    {item.starred ? '★' : '☆'}
                  </button>
                </div>
              </div>
              <div className="mt-1 text-sm text-ink/90">{item.meaning}</div>
              {item.note && <div className="mt-0.5 text-xs text-warn/85">{item.note}</div>}
              <div className="mt-1 text-[11px] text-muted">{item.groupTitle}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
