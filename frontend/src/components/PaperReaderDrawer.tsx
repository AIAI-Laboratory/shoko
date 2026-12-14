import React, { useState } from 'react';
import {
  X,
  FileText,
  ExternalLink,
  RefreshCw,
  Copy,
  Check,
  Plus,
  Trash2,
  Edit3,
  BookOpen,
} from 'lucide-react';
import { LiteratureItem, PaperNote, ResearchQuestion, ZoteroPaperDetails } from '../types';
import { GetZoteroPaperDetails } from '../../wailsjs/go/main/App';
import { backdropMouseDown, useEscapeDismiss } from '../hooks/useEscapeDismiss';
import { useConfirm } from './ConfirmProvider';

interface Props {
  item: LiteratureItem;
  rqs: ResearchQuestion[];
  onUpdateItem: (updated: LiteratureItem) => Promise<void>;
  onOpenEditMetadata: () => void;
  onOpenInAppReader?: () => void;
  onOpenExternal: (url: string) => void;
  onClose: () => void;
}

const NOTE_KIND_STYLES: Record<string, { label: string; dot: string }> = {
  idea: { label: 'Key Idea', dot: 'bg-blue-600' },
  evidence: { label: 'Evidence', dot: 'bg-emerald-600' },
  gap: { label: 'Gap / Limit', dot: 'bg-rose-500' },
  thought: { label: 'My Thought', dot: 'bg-zinc-700' },
  highlight: { label: 'Highlight', dot: 'bg-amber-500' },
};

export const PaperReaderDrawer: React.FC<Props> = ({
  item,
  rqs,
  onUpdateItem,
  onOpenEditMetadata,
  onOpenInAppReader,
  onOpenExternal,
  onClose,
}) => {
  const [drawerTab, setDrawerTab] = useState<'notes' | 'summary'>('notes');
  const confirm = useConfirm();
  const [summary, setSummary] = useState(item.summary || '');
  const [limitations, setLimitations] = useState(item.limitations || '');
  const [dirtyCore, setDirtyCore] = useState(false);

  const [noteKind, setNoteKind] = useState<string>('idea');
  const [noteContent, setNoteContent] = useState('');
  const [notePage, setNotePage] = useState('');
  const [noteRQs, setNoteRQs] = useState<string[]>(item.rqIds || []);

  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');
  const [copiedCite, setCopiedCite] = useState(false);
  useEscapeDismiss(true, onClose);

  const notes = item.notes || [];

  const handleSaveCore = async () => {
    await onUpdateItem({
      ...item,
      summary: summary.trim(),
      limitations: limitations.trim(),
    });
    setDirtyCore(false);
  };

  const handleOpenPDF = async () => {
    if (onOpenInAppReader) {
      onOpenInAppReader();
      return;
    }
    if (item.pdfUri) {
      onOpenExternal(item.pdfUri);
      return;
    }
    if (item.zoteroKey) {
      setSyncing(true);
      try {
        const details = (await GetZoteroPaperDetails(item.zoteroKey)) as unknown as ZoteroPaperDetails;
        if (details.pdfUri) {
          await onUpdateItem({
            ...item,
            pdfAttachKey: details.pdfAttachKey,
            pdfUri: details.pdfUri,
          });
          onOpenExternal(details.pdfUri);
          return;
        }
        setSyncMsg('Không tìm thấy file PDF đính kèm trong Zotero.');
        setTimeout(() => setSyncMsg(''), 3000);
      } catch (err: any) {
        setSyncMsg(err?.toString() || 'Không kết nối được Zotero.');
      } finally {
        setSyncing(false);
      }
    } else if (item.url) {
      onOpenExternal(item.url);
    }
  };

  const handleSyncAnnotations = async () => {
    if (!item.zoteroKey) return;
    setSyncing(true);
    setSyncMsg('');
    try {
      const details = (await GetZoteroPaperDetails(item.zoteroKey)) as unknown as ZoteroPaperDetails;
      const existingKeys = new Set(notes.map((n) => n.zoteroKey).filter(Boolean));
      const fresh = (details.annotations || []).filter((a) => !a.zoteroKey || !existingKeys.has(a.zoteroKey));
      const updated: LiteratureItem = {
        ...item,
        pdfAttachKey: details.pdfAttachKey || item.pdfAttachKey,
        pdfUri: details.pdfUri || item.pdfUri,
        notes: [...fresh, ...notes],
      };
      await onUpdateItem(updated);
      setSyncMsg(
        fresh.length > 0
          ? `Đã đồng bộ ${fresh.length} highlight mới từ Zotero PDF.`
          : 'Tất cả highlight đã được đồng bộ.'
      );
      setTimeout(() => setSyncMsg(''), 2800);
    } catch (err: any) {
      setSyncMsg(err?.toString() || 'Lỗi đồng bộ Zotero.');
    } finally {
      setSyncing(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteContent.trim()) return;
    const newNote: PaperNote = {
      id: `note-${Date.now()}`,
      kind: noteKind,
      content: noteContent.trim(),
      page: notePage.trim(),
      rqIds: noteRQs,
      pdfPageUri:
        item.pdfUri && notePage.trim()
          ? `${item.pdfUri}?page=${encodeURIComponent(notePage.trim())}`
          : '',
      createdAt: new Date().toISOString(),
    };
    await onUpdateItem({
      ...item,
      notes: [newNote, ...notes],
    });
    setNoteContent('');
    setNotePage('');
  };

  const handleDeleteNote = async (noteId: string) => {
    const ok = await confirm({
      title: 'Delete this note?',
      message: 'This note will be removed from the paper.',
    });
    if (!ok) return;
    await onUpdateItem({
      ...item,
      notes: notes.filter((n) => n.id !== noteId),
    });
  };

  const toggleNoteRQ = (rqId: string) => {
    setNoteRQs((prev) =>
      prev.includes(rqId) ? prev.filter((x) => x !== rqId) : [...prev, rqId]
    );
  };

  const copyCite = () => {
    navigator.clipboard.writeText(`\\cite{${item.citeKey}}`);
    setCopiedCite(true);
    setTimeout(() => setCopiedCite(false), 1500);
  };

  return (
    <div
      onMouseDown={backdropMouseDown(onClose)}
      className="fixed inset-0 bg-black/25 backdrop-blur-[1px] z-50 flex justify-end"
    >
      <div className="bg-white w-full max-w-2xl h-full shadow-2xl border-l border-zinc-200 flex flex-col">
        {/* Compact Header */}
        <div className="px-6 pt-4 pb-3 border-b border-zinc-200 space-y-2.5 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs text-zinc-500">
                <code className="font-mono text-[11px] text-zinc-700">{item.citeKey}</code>
                {item.venue && <span className="truncate">· {item.venue}</span>}
                {item.year && <span className="shrink-0">({item.year})</span>}
              </div>
              <h3 className="text-[15px] font-semibold text-zinc-950 leading-snug">{item.title}</h3>
              {item.authors && <p className="text-xs text-zinc-500 truncate">{item.authors}</p>}
            </div>
            <button
              onClick={onClose}
              className="p-1 text-zinc-400 hover:text-zinc-800 rounded hover:bg-zinc-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Single-row Action Bar (no wrapping) */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1.5">
              {(onOpenInAppReader || item.pdfUri || item.zoteroKey || item.url) && (
                <button
                  onClick={handleOpenPDF}
                  disabled={syncing}
                  className="h-7 inline-flex items-center gap-1.5 px-2.5 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition cursor-pointer disabled:opacity-60"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Read PDF
                  <ExternalLink className="w-3 h-3 opacity-80" />
                </button>
              )}
              {item.zoteroKey && (
                <button
                  onClick={handleSyncAnnotations}
                  disabled={syncing}
                  className="h-7 inline-flex items-center gap-1.5 px-2.5 rounded-md text-xs font-medium text-zinc-700 bg-white hover:bg-zinc-100 border border-zinc-200 transition cursor-pointer disabled:opacity-60"
                  title="Đồng bộ highlights từ Zotero PDF"
                >
                  <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
                  Sync Highlights
                </button>
              )}
              {item.zoteroUri && (
                <button
                  onClick={() => onOpenExternal(item.zoteroUri)}
                  className="h-7 inline-flex items-center gap-1 px-2 rounded-md text-xs text-zinc-600 hover:text-zinc-950 bg-white hover:bg-zinc-100 border border-zinc-200 transition cursor-pointer"
                >
                  <BookOpen className="w-3 h-3" />
                  Zotero
                </button>
              )}
              <button
                onClick={copyCite}
                className="h-7 inline-flex items-center gap-1 px-2 rounded-md text-xs font-mono text-zinc-600 hover:text-zinc-950 bg-white hover:bg-zinc-100 border border-zinc-200 transition cursor-pointer"
              >
                {copiedCite ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                \cite
              </button>
            </div>

            <button
              onClick={onOpenEditMetadata}
              className="h-7 inline-flex items-center gap-1 px-2 rounded-md text-xs text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition cursor-pointer shrink-0"
              title="Edit paper metadata"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit
            </button>
          </div>

          {syncMsg && (
            <div className="text-xs text-zinc-700 bg-zinc-100 border border-zinc-200 rounded px-2.5 py-1">
              {syncMsg}
            </div>
          )}
        </div>

        {/* Drawer Sub-tabs: Notes & Highlights | Summary & Gap */}
        <div className="px-6 border-b border-zinc-200 flex items-center gap-6 shrink-0 bg-white">
          <button
            onClick={() => setDrawerTab('notes')}
            className={`py-2 text-xs font-medium border-b-2 -mb-px transition cursor-pointer flex items-center gap-1.5 ${
              drawerTab === 'notes'
                ? 'border-blue-600 text-zinc-950 font-semibold'
                : 'border-transparent text-zinc-500 hover:text-zinc-900'
            }`}
          >
            Notes & Highlights
            <span className="text-[11px] font-normal text-zinc-400 tabular-nums">{notes.length}</span>
          </button>
          <button
            onClick={() => setDrawerTab('summary')}
            className={`py-2 text-xs font-medium border-b-2 -mb-px transition cursor-pointer flex items-center gap-1.5 ${
              drawerTab === 'summary'
                ? 'border-blue-600 text-zinc-950 font-semibold'
                : 'border-transparent text-zinc-500 hover:text-zinc-900'
            }`}
          >
            Paper Summary & Gap
            {(summary || limitations) && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />}
          </button>
        </div>

        {/* Tab 1: Spacious Notes & Highlights Stream */}
        {drawerTab === 'notes' ? (
          <>
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {notes.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-xs text-zinc-400 space-y-1.5 py-12">
                  <p>Chưa có ghi chú hay highlight nào.</p>
                  <p>
                    Ghi nhanh bên dưới hoặc bấm <strong>Sync Highlights</strong> sau khi đánh dấu trên Zotero PDF.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-zinc-100">
                  {notes.map((n) => {
                    const st = NOTE_KIND_STYLES[n.kind] || NOTE_KIND_STYLES.idea;
                    const isHighlight = n.kind === 'highlight';

                    return (
                      <div key={n.id} className="py-4 first:pt-1 group space-y-2">
                        {/* Meta Row */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 border border-zinc-200/80">
                              <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                              {st.label}
                            </span>
                            {n.page &&
                              (n.pdfPageUri ? (
                                <button
                                  onClick={() => onOpenExternal(n.pdfPageUri!)}
                                  className="text-[11px] font-mono text-blue-600 hover:underline cursor-pointer"
                                  title="Nhảy thẳng tới đoạn này trong Zotero PDF"
                                >
                                  p.{n.page} ↗
                                </button>
                              ) : (
                                <span className="text-[11px] font-mono text-zinc-400">p.{n.page}</span>
                              ))}
                            {(n.rqIds || []).map((rqId) => (
                              <span
                                key={rqId}
                                className="font-mono text-[10.5px] font-medium px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-800 border border-zinc-200"
                              >
                                {rqId}
                              </span>
                            ))}
                          </div>
                          <button
                            onClick={() => handleDeleteNote(n.id)}
                            className="opacity-0 group-hover:opacity-100 p-1 text-zinc-400 hover:text-red-600 rounded transition cursor-pointer"
                            title="Delete note"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Content Hierarchy: Researcher's own comment FIRST (bold), PDF quote indented below */}
                        {isHighlight ? (
                          <div className="space-y-1.5">
                            {n.comment && (
                              <p className="text-[13.5px] font-medium text-zinc-950 leading-snug">
                                {n.comment}
                              </p>
                            )}
                            <blockquote className="text-[13px] text-zinc-600 border-l-2 border-zinc-300 pl-3 py-0.5 leading-relaxed">
                              “{n.content}”
                            </blockquote>
                          </div>
                        ) : (
                          <p className="text-[13.5px] text-zinc-900 leading-relaxed">{n.content}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Clean Pinned Bottom Composer (does not block reading!) */}
            <form
              onSubmit={handleAddNote}
              className="px-6 py-3 border-t border-zinc-200 bg-zinc-50/70 space-y-2 shrink-0"
            >
              <div className="flex items-center gap-2 flex-wrap">
                <select
                  value={noteKind}
                  onChange={(e) => setNoteKind(e.target.value)}
                  className="h-7 px-2 text-xs bg-white border border-zinc-300 rounded-md text-zinc-800 focus:outline-none focus:border-blue-600"
                >
                  <option value="idea">Key Idea</option>
                  <option value="evidence">Evidence</option>
                  <option value="gap">Gap / Limit</option>
                  <option value="thought">My Thought</option>
                </select>
                <input
                  value={notePage}
                  onChange={(e) => setNotePage(e.target.value)}
                  placeholder="Page"
                  className="h-7 w-16 px-2 text-xs font-mono bg-white border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                />
                {rqs.map((rq) => {
                  const active = noteRQs.includes(rq.id);
                  return (
                    <button
                      type="button"
                      key={rq.id}
                      onClick={() => toggleNoteRQ(rq.id)}
                      className={`h-7 px-2 rounded-md text-[11px] font-mono border cursor-pointer transition ${
                        active
                          ? 'bg-zinc-900 text-white border-zinc-900'
                          : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400'
                      }`}
                    >
                      {rq.id}
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-2 items-center">
                <input
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Ghi nhanh một ý... (nhấn Enter để lưu)"
                  className="flex-1 h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                />
                <button
                  type="submit"
                  className="h-9 px-3.5 inline-flex items-center gap-1 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md shadow-xs cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            </form>
          </>
        ) : (
          /* Tab 2: Dedicated Paper Summary & Limitations Writing Space */
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
            <div>
              <label className="block text-xs font-semibold text-zinc-800 mb-1.5">
                Core Idea & Method (Ý chính của paper)
              </label>
              <textarea
                rows={5}
                value={summary}
                onChange={(e) => {
                  setSummary(e.target.value);
                  setDirtyCore(true);
                }}
                placeholder="Tóm tắt bài toán, ý tưởng cốt lõi và đóng góp chính của paper này..."
                className="w-full px-3 py-2.5 text-sm border border-zinc-300 rounded-md leading-relaxed focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-800 mb-1.5">
                Limitations / Research Gap (Hạn chế & khoảng trống)
              </label>
              <textarea
                rows={5}
                value={limitations}
                onChange={(e) => {
                  setLimitations(e.target.value);
                  setDirtyCore(true);
                }}
                placeholder="Điểm yếu của phương pháp này là gì? Có liên hệ thế nào với câu hỏi nghiên cứu của bạn?"
                className="w-full px-3 py-2.5 text-sm border border-zinc-300 rounded-md leading-relaxed focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-zinc-400">
                Nội dung này sẽ tự động xuất hiện trong chế độ <strong>Synthesis</strong> & bản nháp LaTeX.
              </span>
              <button
                disabled={!dirtyCore}
                onClick={handleSaveCore}
                className="h-8 px-4 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md shadow-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Save Summary
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
