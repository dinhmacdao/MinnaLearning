import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  DOMAIN_LABELS,
  formatFirestoreError,
  renameStudyGroup,
  SUBTYPE_LABELS,
  type DomainType,
  type StudyItem,
} from '@nihongo/shared';
import { MdImportPanel } from './MdImportPanel';
import { QuickEditModal } from './QuickEditModal';
import { SafeDeleteModal } from './SafeDeleteModal';

interface DataManagerScreenProps {
  items: StudyItem[];
  existingIds: ReadonlySet<string>;
  loading: boolean;
  error: string | null;
  canWrite: boolean;
  initialDomain?: DomainType;
  initialGroupKey?: string;
  onToggleStar: (item: StudyItem) => void;
  onNotify: (message: string) => void;
  onBackHome: () => void;
}

type DomainFilter = 'all' | DomainType;

export function DataManagerScreen({
  items,
  existingIds,
  loading,
  error,
  canWrite,
  initialDomain,
  initialGroupKey,
  onToggleStar,
  onNotify,
  onBackHome,
}: DataManagerScreenProps) {
  const [domainFilter, setDomainFilter] = useState<DomainFilter>(initialDomain ?? 'all');
  const [groupFilter, setGroupFilter] = useState<string>(initialGroupKey ?? 'all');
  const [weakOnly, setWeakOnly] = useState<boolean>(false);
  const [starredOnly, setStarredOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [editingItem, setEditingItem] = useState<StudyItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<StudyItem | null>(null);

  // Rename selected list state
  const [renamingGroup, setRenamingGroup] = useState<boolean>(false);
  const [renameTitleDraft, setRenameTitleDraft] = useState<string>('');
  const [renameSaving, setRenameSaving] = useState<boolean>(false);

  useEffect(() => {
    if (initialDomain) setDomainFilter(initialDomain);
    if (initialGroupKey) setGroupFilter(initialGroupKey);
  }, [initialDomain, initialGroupKey]);

  // Build available group options based on current domainFilter
  const availableGroups = useMemo(() => {
    const map = new Map<string, { key: string; group: string; title: string; count: number }>();
    for (const item of items) {
      if (domainFilter !== 'all' && item.domain !== domainFilter) continue;
      const key = `${item.domain}::${item.group}`;
      const prev = map.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        map.set(key, {
          key,
          group: item.group,
          title: item.groupTitle || `Nhóm ${item.group}`,
          count: 1,
        });
      }
    }
    return Array.from(map.values());
  }, [items, domainFilter]);

  const selectedGroupMeta = useMemo(
    () => availableGroups.find((g) => g.key === groupFilter) ?? null,
    [availableGroups, groupFilter],
  );

  const handleRenameGroupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedGroupMeta || !canWrite) return;
    const clean = renameTitleDraft.trim();
    if (!clean) return;

    const targetIds = items
      .filter((it) => `${it.domain}::${it.group}` === selectedGroupMeta.key)
      .map((it) => it.id);
    if (targetIds.length === 0) return;

    setRenameSaving(true);
    try {
      await renameStudyGroup(targetIds, clean);
      onNotify(`Đã đổi tên list thành "${clean}" (${targetIds.length} mục).`);
      setRenamingGroup(false);
    } catch (err) {
      onNotify(formatFirestoreError(err));
    } finally {
      setRenameSaving(false);
    }
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (domainFilter !== 'all' && item.domain !== domainFilter) return false;
      if (groupFilter !== 'all' && `${item.domain}::${item.group}` !== groupFilter) return false;
      if (weakOnly && item.weakScore <= 0) return false;
      if (starredOnly && !item.starred) return false;
      if (q !== '') {
        const haystack = [
          item.prompt,
          item.kana ?? '',
          item.romaji.join(' '),
          item.meaning,
          item.note ?? '',
          item.groupTitle,
          item.group,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [items, domainFilter, groupFilter, weakOnly, starredOnly, searchQuery]);

  const domainCounts = useMemo(() => {
    const counts: Record<DomainFilter, number> = {
      all: items.length,
      vocab: 0,
      grammar: 0,
      conjugation: 0,
      other: 0,
    };
    for (const item of items) {
      counts[item.domain] += 1;
    }
    return counts;
  }, [items]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">Quản lý Dữ liệu Học tập</h1>
          <p className="mt-0.5 text-sm text-muted">
            Import file <code className="text-ink">.md</code>, tìm kiếm, sửa nhanh và xóa an toàn
            đồng bộ trực tiếp với Firestore.
          </p>
        </div>

        <button
          type="button"
          onClick={onBackHome}
          className="rounded-lg border border-[#2e3a54] bg-panel-2 px-3.5 py-1.5 text-sm text-ink transition hover:border-accent"
        >
          ← Về Trang chính
        </button>
      </div>

      {/* Drag-drop MD Import */}
      <MdImportPanel canWrite={canWrite} existingIds={existingIds} onNotify={onNotify} />

      {/* Firestore Data Table */}
      <section className="rounded-card border border-[#262f42] bg-panel p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Kho dữ liệu trên Firestore ({filteredItems.length}/{items.length} mục)
          </h2>

          {/* Domain filter tabs */}
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'vocab', 'grammar', 'conjugation', 'other'] as const).map((tab) => {
              const active = domainFilter === tab;
              const label = tab === 'all' ? 'Tất cả' : DOMAIN_LABELS[tab];
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setDomainFilter(tab);
                    setGroupFilter('all');
                  }}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    active
                      ? 'border-accent bg-[#1c3a6e] text-ink'
                      : 'border-[#2e3a54] bg-panel-2 text-muted hover:border-accent hover:text-ink'
                  }`}
                >
                  {label} <span className="opacity-75">({domainCounts[tab]})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Search & Group filter row */}
        <div className="mb-3 grid gap-3 sm:grid-cols-[1fr_240px_auto_auto]">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo Kanji, Kana, Romaji, Nghĩa, Ghi chú…"
            className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3.5 py-2 text-sm text-ink outline-none placeholder:text-muted focus:border-accent"
          />

          <select
            value={groupFilter}
            onChange={(e) => {
              setGroupFilter(e.target.value);
              setRenamingGroup(false);
            }}
            className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
          >
            <option value="all">Tất cả bài / thể ({availableGroups.length})</option>
            {availableGroups.map((g) => (
              <option key={g.key} value={g.key}>
                {g.title} ({g.count})
              </option>
            ))}
          </select>

          <label className="inline-flex cursor-pointer select-none items-center gap-2 rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={weakOnly}
              onChange={(e) => setWeakOnly(e.target.checked)}
              className="accent-accent"
            />
            <span>🔥 Yếu</span>
          </label>

          <label className="inline-flex cursor-pointer select-none items-center gap-2 rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={starredOnly}
              onChange={(e) => setStarredOnly(e.target.checked)}
              className="accent-warn"
            />
            <span>⭐ Sao</span>
          </label>
        </div>

        {/* Selected List Rename Bar */}
        {selectedGroupMeta && (
          <div className="mb-4 rounded-lg border border-accent/35 bg-[#162238] px-4 py-2.5">
            {renamingGroup ? (
              <form
                onSubmit={handleRenameGroupSubmit}
                className="flex flex-wrap items-center gap-2"
              >
                <span className="text-xs text-muted">Đổi tên list:</span>
                <input
                  type="text"
                  autoFocus
                  value={renameTitleDraft}
                  onChange={(e) => setRenameTitleDraft(e.target.value)}
                  className="min-w-[220px] flex-1 rounded-md border border-accent bg-panel-2 px-3 py-1.5 text-sm text-ink outline-none"
                  required
                />
                <button
                  type="submit"
                  disabled={renameSaving || !canWrite || !renameTitleDraft.trim()}
                  className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-45"
                >
                  {renameSaving ? 'Đang lưu…' : 'Lưu tên'}
                </button>
                <button
                  type="button"
                  onClick={() => setRenamingGroup(false)}
                  disabled={renameSaving}
                  className="rounded-md border border-[#2e3a54] px-2.5 py-1.5 text-xs text-muted"
                >
                  Hủy
                </button>
              </form>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-ink">
                  Đang xem list: <strong>{selectedGroupMeta.title}</strong> ({selectedGroupMeta.count}{' '}
                  mục)
                </div>
                <button
                  type="button"
                  disabled={!canWrite}
                  title={canWrite ? 'Đổi tên hiển thị cho toàn bộ từ trong list này' : 'Cần đăng nhập Google'}
                  onClick={() => {
                    setRenameTitleDraft(selectedGroupMeta.title);
                    setRenamingGroup(true);
                  }}
                  className="rounded-md border border-accent/50 bg-panel-2 px-3 py-1 text-xs font-medium text-accent transition hover:border-accent disabled:opacity-40"
                >
                  ✏️ Đổi tên list
                </button>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-lg border border-bad bg-[#3a2430] px-4 py-3 text-sm text-ink">
            {error}
          </div>
        )}

        {loading ? (
          <div className="py-10 text-center text-sm text-muted">
            Đang tải dữ liệu từ Firestore (hoặc bộ nhớ đệm offline)…
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#3a4763] bg-panel-2/40 py-10 text-center text-sm text-muted">
            Chưa có dữ liệu nào trên Firestore. Hãy kéo thả 3 file trong{' '}
            <code className="text-ink">sample-data/</code> vào khung phía trên để bắt đầu.
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted">
            Không tìm thấy mục nào khớp với bộ lọc hiện tại.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[#262f42]">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#262f42] bg-panel-2 text-xs text-muted">
                  <th className="px-3.5 py-2.5 font-medium">Prompt / Kana</th>
                  <th className="px-3.5 py-2.5 font-medium">Romaji</th>
                  <th className="px-3.5 py-2.5 font-medium">Nghĩa / Công thức</th>
                  <th className="px-3.5 py-2.5 font-medium">Phân loại & Nhóm</th>
                  <th className="px-3.5 py-2.5 text-center font-medium">Độ yếu</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setEditingItem(item)}
                    className="cursor-pointer border-b border-[#1f2738] transition hover:bg-panel-2/70 last:border-b-0"
                  >
                    <td className="px-3.5 py-2.5 align-top">
                      <div className="font-medium text-ink">{item.prompt}</div>
                      {item.kana && <div className="text-xs text-muted">{item.kana}</div>}
                    </td>
                    <td className="px-3.5 py-2.5 align-top font-mono text-xs text-muted">
                      {item.romaji.length > 0 ? item.romaji.join(', ') : '—'}
                    </td>
                    <td className="px-3.5 py-2.5 align-top">
                      <div className="text-ink/95">{item.meaning}</div>
                      {item.note && (
                        <div className="mt-0.5 text-xs text-muted">{item.note}</div>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-[#1c3a6e] px-1.5 py-0.5 text-[11px] font-medium text-[#bcd3f8]">
                          {SUBTYPE_LABELS[item.subType]}
                        </span>
                        <span className="text-xs text-muted">{item.groupTitle}</span>
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-center align-top">
                      <span
                        className={`inline-block min-w-[28px] rounded-full px-2 py-0.5 text-xs font-semibold ${
                          item.weakScore > 0
                            ? 'bg-bad/20 text-bad'
                            : 'bg-ok/15 text-ok'
                        }`}
                      >
                        {item.weakScore}
                      </span>
                    </td>
                    <td
                      className="px-3.5 py-2.5 text-right align-top"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onToggleStar(item)}
                          title={item.starred ? 'Bỏ đánh dấu sao' : 'Đánh dấu sao xem lại'}
                          className={`rounded-md border px-2 py-1 text-xs transition ${
                            item.starred
                              ? 'border-warn/60 bg-warn/15 text-warn'
                              : 'border-[#2e3a54] bg-panel-2 text-muted hover:border-warn hover:text-warn'
                          }`}
                        >
                          {item.starred ? '★' : '☆'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingItem(item)}
                          className="rounded-md border border-[#2e3a54] bg-panel-2 px-2.5 py-1 text-xs text-ink transition hover:border-accent"
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingItem(item)}
                          className="rounded-md border border-[#2e3a54] bg-transparent px-2.5 py-1 text-xs text-muted transition hover:border-bad hover:text-bad"
                        >
                          Xóa
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <QuickEditModal
        item={editingItem}
        canWrite={canWrite}
        onClose={() => setEditingItem(null)}
        onSaved={(updatedPrompt) => onNotify(`Đã lưu thay đổi cho "${updatedPrompt}".`)}
      />

      <SafeDeleteModal
        item={deletingItem}
        canWrite={canWrite}
        onClose={() => setDeletingItem(null)}
        onDeleted={(deletedPrompt) => onNotify(`Đã xóa vĩnh viễn "${deletedPrompt}".`)}
      />
    </div>
  );
}
