import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  DOMAIN_LABELS,
  DOMAIN_SUBTYPES,
  formatFirestoreError,
  renameStudyGroup,
  SUBTYPE_LABELS,
  updateStudyItemContent,
  type DomainType,
  type StudyDataStats,
  type StudyItem,
  type StudyItemContentPatch,
  type SubType,
} from '@nihongo/shared';

interface MobileListScreenProps {
  items: StudyItem[];
  stats: StudyDataStats;
  initialDomain?: DomainType;
  initialGroup?: string | null;
  canWriteFirestore: boolean;
  onToggleStar: (item: StudyItem) => void;
  onSaveLocalItemEdit: (id: string, patch: StudyItemContentPatch) => void;
  onSaveLocalGroupTitle: (domain: DomainType, group: string, newTitle: string) => void;
  onStartQuiz: (sessionItems: StudyItem[], label: string) => void;
  onNotify: (msg: string) => void;
}

interface ListGroup {
  domain: DomainType;
  group: string;
  groupTitle: string;
  items: StudyItem[];
  weakCount: number;
  starredCount: number;
}

const ALL_DOMAINS: readonly DomainType[] = ['vocab', 'grammar', 'conjugation', 'other'];

export function MobileListScreen({
  items,
  stats,
  initialDomain,
  initialGroup,
  canWriteFirestore,
  onToggleStar,
  onSaveLocalItemEdit,
  onSaveLocalGroupTitle,
  onStartQuiz,
  onNotify,
}: MobileListScreenProps) {
  const [domainTab, setDomainTab] = useState<DomainType>(initialDomain ?? 'vocab');
  const [openGroup, setOpenGroup] = useState<string | null>(initialGroup ?? null);
  const [searchText, setSearchText] = useState('');

  // Rename list state
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameSaving, setRenameSaving] = useState(false);

  // Edit word modal state
  const [editingItem, setEditingItem] = useState<StudyItem | null>(null);
  const [editPrompt, setEditPrompt] = useState('');
  const [editKana, setEditKana] = useState('');
  const [editRomaji, setEditRomaji] = useState('');
  const [editMeaning, setEditMeaning] = useState('');
  const [editSubType, setEditSubType] = useState<SubType>('other');
  const [editNote, setEditNote] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    if (initialDomain) setDomainTab(initialDomain);
    if (initialGroup !== undefined) setOpenGroup(initialGroup);
  }, [initialDomain, initialGroup]);

  const groups = useMemo<ListGroup[]>(() => {
    const map = new Map<string, ListGroup>();
    for (const item of items) {
      if (item.domain !== domainTab) continue;
      const prev = map.get(item.group);
      if (prev) {
        prev.items.push(item);
        if (item.weakScore > 0) prev.weakCount += 1;
        if (item.starred) prev.starredCount += 1;
      } else {
        map.set(item.group, {
          domain: item.domain,
          group: item.group,
          groupTitle:
            item.groupTitle ||
            (domainTab === 'conjugation' || domainTab === 'other'
              ? item.group
              : `Bài ${item.group}`),
          items: [item],
          weakCount: item.weakScore > 0 ? 1 : 0,
          starredCount: item.starred ? 1 : 0,
        });
      }
    }
    return Array.from(map.values());
  }, [items, domainTab]);

  const activeGroupObj = useMemo(
    () => groups.find((g) => g.group === openGroup) ?? null,
    [groups, openGroup],
  );

  const filteredWords = useMemo(() => {
    if (!activeGroupObj) return [];
    const q = searchText.trim().toLowerCase();
    if (!q) return activeGroupObj.items;
    return activeGroupObj.items.filter((it) =>
      [it.prompt, it.kana ?? '', it.romaji.join(' '), it.meaning, it.note ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [activeGroupObj, searchText]);

  const openEditModal = (item: StudyItem) => {
    setEditingItem(item);
    setEditPrompt(item.prompt);
    setEditKana(item.kana ?? '');
    setEditRomaji(item.romaji.join(', '));
    setEditMeaning(item.meaning);
    setEditSubType(item.subType);
    setEditNote(item.note ?? '');
    setEditError(null);
  };

  const handleSaveRename = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeGroupObj) return;
    const clean = renameDraft.trim();
    if (!clean) return;

    setRenameSaving(true);
    try {
      onSaveLocalGroupTitle(activeGroupObj.domain, activeGroupObj.group, clean);
      if (canWriteFirestore) {
        await renameStudyGroup(
          activeGroupObj.items.map((it) => it.id),
          clean,
        );
        onNotify(`Đã đổi tên list thành "${clean}" trên Firebase.`);
      } else {
        onNotify(`Đã đổi tên list thành "${clean}" (lưu cục bộ trên máy).`);
      }
      setRenaming(false);
    } catch (err) {
      onNotify(formatFirestoreError(err));
    } finally {
      setRenameSaving(false);
    }
  };

  const handleSaveItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;

    const cleanPrompt = editPrompt.trim();
    const cleanMeaning = editMeaning.trim();
    const parsedRomaji = editRomaji
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (!cleanPrompt) {
      setEditError('Prompt không được để trống.');
      return;
    }
    if (!cleanMeaning) {
      setEditError('Nghĩa / Công thức không được để trống.');
      return;
    }
    if (editingItem.domain === 'vocab' && parsedRomaji.length === 0) {
      setEditError('Từ vựng cần ít nhất 1 cách gõ Romaji.');
      return;
    }

    const patch: StudyItemContentPatch = {
      prompt: cleanPrompt,
      kana: editKana.trim() || undefined,
      romaji: parsedRomaji,
      meaning: cleanMeaning,
      subType: editSubType,
      groupTitle: activeGroupObj?.groupTitle ?? editingItem.groupTitle,
      note: editNote.trim() || undefined,
    };

    setEditSaving(true);
    setEditError(null);
    try {
      onSaveLocalItemEdit(editingItem.id, patch);
      if (canWriteFirestore) {
        await updateStudyItemContent(editingItem.id, patch);
        onNotify(`Đã cập nhật "${cleanPrompt}" lên Firebase.`);
      } else {
        onNotify(`Đã lưu sửa "${cleanPrompt}" (lưu cục bộ trên máy).`);
      }
      setEditingItem(null);
    } catch (err) {
      setEditError(formatFirestoreError(err));
    } finally {
      setEditSaving(false);
    }
  };

  // Detail View: Inside a specific list
  if (activeGroupObj) {
    return (
      <div className="flex flex-col gap-3.5 pb-24">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setOpenGroup(null);
              setSearchText('');
              setRenaming(false);
            }}
            className="rounded-lg border border-[#2e3a54] bg-panel px-3 py-1.5 text-xs font-medium text-ink"
          >
            ← Danh sách bài
          </button>

          <button
            type="button"
            onClick={() =>
              onStartQuiz(
                activeGroupObj.items,
                `${DOMAIN_LABELS[activeGroupObj.domain]}: ${activeGroupObj.groupTitle}`,
              )
            }
            className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white"
          >
            ▶ Học list này ({activeGroupObj.items.length})
          </button>
        </div>

        {/* List Title & Rename Bar */}
        <section className="rounded-card border border-[#262f42] bg-panel p-4">
          {renaming ? (
            <form onSubmit={handleSaveRename} className="space-y-2.5">
              <label className="block text-xs font-medium text-muted">
                Tên mới của list ({activeGroupObj.items.length} mục):
              </label>
              <input
                type="text"
                autoFocus
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                className="w-full rounded-lg border border-accent bg-panel-2 px-3 py-2 text-sm text-ink outline-none"
                required
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRenaming(false)}
                  disabled={renameSaving}
                  className="rounded-lg border border-[#2e3a54] px-3 py-1.5 text-xs text-muted"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={renameSaving || !renameDraft.trim()}
                  className="rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {renameSaving ? 'Đang lưu…' : 'Lưu tên list'}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wider text-muted">
                  {DOMAIN_LABELS[activeGroupObj.domain]} · mã nhóm{' '}
                  <code className="text-ink">{activeGroupObj.group}</code>
                </div>
                <h2 className="mt-0.5 text-base font-semibold text-ink">
                  {activeGroupObj.groupTitle}
                </h2>
                <div className="mt-1 text-xs text-muted">
                  {activeGroupObj.items.length} mục · 🔥 {activeGroupObj.weakCount} yếu · ⭐{' '}
                  {activeGroupObj.starredCount} đánh dấu
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRenameDraft(activeGroupObj.groupTitle);
                  setRenaming(true);
                }}
                className="shrink-0 rounded-lg border border-[#2e3a54] bg-panel-2 px-2.5 py-1.5 text-xs text-accent"
              >
                ✏️ Đổi tên
              </button>
            </div>
          )}
        </section>

        {/* Search inside list */}
        <input
          type="search"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="Tìm từ trong list này…"
          className="w-full rounded-xl border border-[#2e3a54] bg-panel px-3.5 py-2.5 text-sm text-ink outline-none placeholder:text-muted focus:border-accent"
        />

        {/* Word Cards */}
        <ul className="space-y-2">
          {filteredWords.map((item) => (
            <li
              key={item.id}
              className="rounded-card border border-[#262f42] bg-panel px-3.5 py-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-base font-semibold text-ink">{item.prompt}</span>
                    {item.kana && <span className="text-xs text-ok">{item.kana}</span>}
                  </div>
                  {item.romaji.length > 0 && (
                    <div className="mt-0.5 font-mono text-[11px] text-muted">
                      [{item.romaji.join(', ')}]
                    </div>
                  )}
                  <div className="mt-1 text-sm text-ink/95">{item.meaning}</div>
                  {item.note && <div className="mt-0.5 text-xs text-warn/90">{item.note}</div>}
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onToggleStar(item)}
                      aria-label={item.starred ? 'Bỏ đánh dấu sao' : 'Đánh dấu sao'}
                      className={`rounded-lg border px-2.5 py-1 text-sm ${
                        item.starred
                          ? 'border-warn/60 bg-warn/15 text-warn'
                          : 'border-[#2e3a54] bg-panel-2 text-muted'
                      }`}
                    >
                      {item.starred ? '★' : '☆'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="rounded-lg border border-[#2e3a54] bg-panel-2 px-2.5 py-1 text-xs text-accent"
                    >
                      Sửa
                    </button>
                  </div>
                  <span className="rounded bg-[#1c3a6e] px-1.5 py-0.5 text-[10px] text-[#bcd3f8]">
                    {SUBTYPE_LABELS[item.subType]}
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>

        {/* Mobile Edit Item Modal */}
        {editingItem && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4"
            onClick={() => {
              if (!editSaving) setEditingItem(null);
            }}
          >
            <div
              className="safe-bottom max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-[#2e3a54] bg-panel p-5 sm:rounded-card"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-base font-semibold text-ink">Sửa từ trong list</h3>
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  disabled={editSaving}
                  className="rounded px-2 py-1 text-xs text-muted"
                >
                  Đóng
                </button>
              </div>

              <form onSubmit={handleSaveItem} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs text-muted">Prompt *</label>
                  <input
                    type="text"
                    value={editPrompt}
                    onChange={(e) => setEditPrompt(e.target.value)}
                    className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-xs text-muted">Kana</label>
                    <input
                      type="text"
                      value={editKana}
                      onChange={(e) => setEditKana(e.target.value)}
                      className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-muted">Phân loại</label>
                    <select
                      value={editSubType}
                      onChange={(e) => setEditSubType(e.target.value as SubType)}
                      className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-2.5 py-2 text-sm text-ink outline-none focus:border-accent"
                    >
                      {DOMAIN_SUBTYPES[editingItem.domain].map((st) => (
                        <option key={st} value={st}>
                          {SUBTYPE_LABELS[st]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted">
                    Romaji (ngăn cách dấu phẩy)
                  </label>
                  <input
                    type="text"
                    value={editRomaji}
                    onChange={(e) => setEditRomaji(e.target.value)}
                    className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 font-mono text-sm text-ink outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted">Nghĩa / Công thức *</label>
                  <input
                    type="text"
                    value={editMeaning}
                    onChange={(e) => setEditMeaning(e.target.value)}
                    className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted">Ghi chú</label>
                  <textarea
                    rows={2}
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    className="w-full rounded-lg border border-[#2e3a54] bg-panel-2 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                  />
                </div>

                {editError && (
                  <div className="rounded-lg border border-bad bg-[#3a2430] px-3 py-2 text-xs text-ink">
                    {editError}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditingItem(null)}
                    disabled={editSaving}
                    className="rounded-lg border border-[#2e3a54] bg-panel-2 px-4 py-2 text-sm text-ink"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={editSaving}
                    className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {editSaving ? 'Đang lưu…' : 'Lưu thay đổi'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Overview: Pick a list to inspect & edit
  return (
    <div className="flex flex-col gap-3.5 pb-24">
      <div className="grid grid-cols-4 gap-1 rounded-card border border-[#262f42] bg-panel p-1.5">
        {ALL_DOMAINS.map((tab) => {
          const active = domainTab === tab;
          const shortName =
            tab === 'vocab'
              ? 'Từ vựng'
              : tab === 'grammar'
                ? 'Ngữ pháp'
                : tab === 'conjugation'
                  ? 'Chia thì'
                  : 'Khác';
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setDomainTab(tab)}
              className={`flex flex-col items-center justify-center rounded-lg px-1.5 py-2 text-[11px] font-semibold transition ${
                active
                  ? 'bg-[#1c3a6e] text-ink ring-1 ring-accent'
                  : 'text-muted active:bg-panel-2'
              }`}
            >
              <span>{shortName}</span>
              <span className="mt-0.5 text-[10px] font-normal opacity-80">
                {stats.byDomain[tab]}
              </span>
            </button>
          );
        })}
      </div>

      {groups.length === 0 ? (
        <div className="rounded-card border border-[#262f42] bg-panel p-6 text-center text-xs text-muted">
          Chưa có danh sách nào cho mục {DOMAIN_LABELS[domainTab]}.
        </div>
      ) : (
        <ul className="space-y-2">
          {groups.map((grp) => (
            <li key={grp.group}>
              <button
                type="button"
                onClick={() => setOpenGroup(grp.group)}
                className="flex w-full items-center justify-between gap-3 rounded-card border border-[#262f42] bg-panel px-4 py-3 text-left transition active:scale-[0.99] active:border-accent"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-ink">
                    {grp.groupTitle}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2.5 text-xs text-muted">
                    <span>{grp.items.length} mục</span>
                    {grp.weakCount > 0 && (
                      <span className="text-bad">🔥 {grp.weakCount}</span>
                    )}
                    {grp.starredCount > 0 && (
                      <span className="text-warn">⭐ {grp.starredCount}</span>
                    )}
                  </div>
                </div>
                <span className="shrink-0 text-xs text-accent">Xem / Sửa →</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
