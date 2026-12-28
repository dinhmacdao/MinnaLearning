import { useMemo, useRef, useState, type DragEvent } from 'react';
import { parseMdFiles } from '../../services/mdParser';
import {
  batchUpsertItems,
  formatFirestoreError,
} from '../../services/firestoreService';
import type { MdParseResult, StudyItemInput } from '../../types/study';
import { DOMAIN_LABELS } from './labels';

interface MdImportPanelProps {
  canWrite: boolean;
  existingIds: ReadonlySet<string>;
  onNotify: (message: string) => void;
}

export function MdImportPanel({
  canWrite,
  existingIds,
  onNotify,
}: MdImportPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [results, setResults] = useState<MdParseResult[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{ processed: number; total: number } | null>(
    null,
  );
  const [syncError, setSyncError] = useState<string | null>(null);

  const validItems = useMemo<StudyItemInput[]>(() => {
    const deduped = new Map<string, StudyItemInput>();
    for (const r of results) {
      if (!r.ok) continue;
      for (const item of r.items) {
        deduped.set(item.id, item);
      }
    }
    return Array.from(deduped.values());
  }, [results]);

  const previewCounts = useMemo(() => {
    let newCount = 0;
    let updateCount = 0;
    for (const item of validItems) {
      if (existingIds.has(item.id)) {
        updateCount += 1;
      } else {
        newCount += 1;
      }
    }
    return { newCount, updateCount };
  }, [validItems, existingIds]);

  const invalidResults = useMemo(() => results.filter((r) => !r.ok), [results]);
  const validResults = useMemo(() => results.filter((r) => r.ok), [results]);

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setSyncError(null);
    setParsing(true);
    try {
      const parsed = await parseMdFiles(files);
      setResults(parsed);
    } finally {
      setParsing(false);
    }
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await handleFiles(e.dataTransfer.files);
    }
  };

  const handleSync = async () => {
    if (!canWrite) {
      setSyncError('Bạn cần đăng nhập Google trước khi đồng bộ lên Firebase.');
      return;
    }
    if (validItems.length === 0) return;

    setSyncError(null);
    setSyncing(true);
    setSyncProgress({ processed: 0, total: validItems.length });
    try {
      const summary = await batchUpsertItems(
        validItems,
        existingIds,
        (processed, total) => setSyncProgress({ processed, total }),
      );
      onNotify(
        `Đã đồng bộ ${summary.totalCount} mục (${summary.createdCount} mới, ${summary.updatedCount} cập nhật giữ nguyên weakScore).`,
      );
      // Keep invalid files visible so user can fix them; clear synced valid ones
      setResults((prev) => prev.filter((r) => !r.ok));
    } catch (err) {
      setSyncError(formatFirestoreError(err));
    } finally {
      setSyncing(false);
      setSyncProgress(null);
    }
  };

  return (
    <section className="rounded-card border border-[#262f42] bg-panel p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Import file Markdown (.md)
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Kéo thả nhiều file <code className="text-ink">.md</code> (YAML frontmatter +{' '}
            <code className="text-ink">items:</code>). Import lại cùng một từ sẽ tự cập nhật nội
            dung và giữ nguyên <code className="text-ink">weakScore</code>.
          </p>
        </div>

        {results.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setResults([]);
              setSyncError(null);
            }}
            disabled={syncing}
            className="rounded-lg border border-[#2e3a54] bg-transparent px-3 py-1 text-xs text-muted transition hover:border-ink hover:text-ink disabled:opacity-50"
          >
            Xóa danh sách tạm
          </button>
        )}
      </div>

      {/* Dropzone */}
      <div
        onDragEnter={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!isDragging) setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setIsDragging(false);
        }}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-7 text-center transition ${
          isDragging
            ? 'border-accent bg-accent/10'
            : 'border-[#3a4763] bg-panel-2/60 hover:border-accent/80 hover:bg-panel-2'
        }`}
      >
        <p className="text-sm font-medium text-ink">
          {parsing
            ? 'Đang kiểm tra cú pháp các file .md…'
            : 'Kéo thả các file .md vào đây hoặc bấm để chọn file'}
        </p>
        <p className="mt-1 text-xs text-muted">
          Hỗ trợ chọn cùng lúc nhiều file từ thư mục <code className="text-ink">sample-data/</code>{' '}
          hoặc bộ bài Minna no Nihongo
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".md,text/markdown"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) {
              void handleFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />
      </div>

      {/* Validation Errors */}
      {invalidResults.length > 0 && (
        <div className="mt-4 rounded-lg border border-bad bg-[#3a2430] p-4 text-sm">
          <h3 className="font-semibold text-bad">
            Phát hiện lỗi ở {invalidResults.length} file (không thể đồng bộ các file này):
          </h3>
          <div className="mt-2 space-y-3">
            {invalidResults.map((res) => (
              <div key={res.filename} className="rounded-md bg-bg/50 p-3">
                <div className="font-mono text-xs font-semibold text-ink">{res.filename}</div>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-ink/90">
                  {res.errors.map((err, idx) => (
                    <li key={`${res.filename}-${idx}`}>
                      {err.line !== undefined && (
                        <span className="mr-1.5 rounded bg-bad/25 px-1.5 py-0.5 font-mono text-[11px] text-bad">
                          Dòng {err.line}
                        </span>
                      )}
                      <span>{err.message}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Valid Preview & Sync Action */}
      {validResults.length > 0 && (
        <div className="mt-4 rounded-lg border border-ok/40 bg-ok/5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-ok">
                Hợp lệ: {validResults.length} file — {validItems.length} mục sẵn sàng đồng bộ
              </p>
              <p className="mt-0.5 text-xs text-muted">
                Thêm mới: <strong className="text-ink">{previewCounts.newCount}</strong> • Cập nhật
                (giữ nguyên weakScore):{' '}
                <strong className="text-ink">{previewCounts.updateCount}</strong>
              </p>
            </div>

            <button
              type="button"
              onClick={handleSync}
              disabled={syncing || !canWrite || validItems.length === 0}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {syncing && syncProgress
                ? `Đang đồng bộ (${syncProgress.processed}/${syncProgress.total})…`
                : 'Đồng bộ lên Firebase'}
            </button>
          </div>

          {!canWrite && (
            <p className="mt-2 text-xs text-warn">
              Hãy nhấn <strong>Đăng nhập Google</strong> ở góc trên bên phải để bật nút Đồng bộ lên
              Firebase.
            </p>
          )}

          {/* File summary badges */}
          <div className="mt-3 flex flex-wrap gap-2">
            {validResults.map((res) => {
              const first = res.items[0];
              return (
                <span
                  key={res.filename}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#2e3a54] bg-panel-2 px-3 py-1 text-xs text-ink"
                >
                  <span className="font-mono">{res.filename}</span>
                  <span className="text-muted">·</span>
                  <span className="text-accent">
                    {first ? DOMAIN_LABELS[first.domain] : ''}
                  </span>
                  <span className="text-muted">({res.items.length} mục)</span>
                </span>
              );
            })}
          </div>

          {/* Compact preview table (first 8 items) */}
          <div className="mt-3 overflow-x-auto rounded-lg border border-[#262f42] bg-bg/60">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#262f42] text-muted">
                  <th className="px-3 py-2 font-medium">Trạng thái</th>
                  <th className="px-3 py-2 font-medium">Prompt</th>
                  <th className="px-3 py-2 font-medium">Kana / Romaji</th>
                  <th className="px-3 py-2 font-medium">Nghĩa / Công thức</th>
                  <th className="px-3 py-2 font-medium">Nhóm</th>
                </tr>
              </thead>
              <tbody>
                {validItems.slice(0, 8).map((item) => {
                  const isUpdate = existingIds.has(item.id);
                  return (
                    <tr key={item.id} className="border-b border-[#1f2738] last:border-b-0">
                      <td className="px-3 py-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                            isUpdate
                              ? 'bg-warn/20 text-warn'
                              : 'bg-ok/20 text-ok'
                          }`}
                        >
                          {isUpdate ? 'Cập nhật' : 'Mới'}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-medium text-ink">{item.prompt}</td>
                      <td className="px-3 py-2 text-muted">
                        {item.kana ? `${item.kana} ` : ''}
                        {item.romaji.length > 0 && (
                          <span className="font-mono text-[11px]">[{item.romaji.join(', ')}]</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-ink/90">{item.meaning}</td>
                      <td className="px-3 py-2 text-muted">{item.groupTitle}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {validItems.length > 8 && (
              <div className="border-t border-[#262f42] px-3 py-1.5 text-center text-[11px] text-muted">
                … và còn {validItems.length - 8} mục khác sẽ được đồng bộ.
              </div>
            )}
          </div>
        </div>
      )}

      {syncError && (
        <div className="mt-3 rounded-lg border border-bad bg-[#3a2430] px-4 py-2.5 text-xs text-ink">
          <strong className="text-bad">Lỗi đồng bộ: </strong>
          {syncError}
        </div>
      )}
    </section>
  );
}
