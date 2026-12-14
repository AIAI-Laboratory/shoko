import React, { useState } from 'react';
import { Copy, Check, FileText } from 'lucide-react';
import { LiteratureItem, PaperNote, ProjectBundle } from '../types';

interface Props {
  bundle: ProjectBundle;
  onSelectPaper: (item: LiteratureItem) => void;
}

type GroupMode = 'rq' | 'kind' | 'role';

interface FlattenedNote {
  paper: LiteratureItem;
  note: PaperNote;
}

const KIND_ORDER = [
  { id: 'idea', label: 'Key Ideas (Ý chính)' },
  { id: 'evidence', label: 'Evidence (Bằng chứng)' },
  { id: 'gap', label: 'Gaps & Limitations (Khoảng trống)' },
  { id: 'thought', label: 'My Thoughts (Nhận xét của tôi)' },
  { id: 'highlight', label: 'Zotero PDF Highlights' },
];

const ROLE_ORDER = [
  { id: 'motivation', label: 'Motivation' },
  { id: 'gap', label: 'Gap / Evidence' },
  { id: 'baseline', label: 'Baselines' },
  { id: 'method', label: 'Methods' },
  { id: 'dataset', label: 'Datasets' },
];

export const LiteratureSynthesisView: React.FC<Props> = ({ bundle, onSelectPaper }) => {
  const { literature, rqs } = bundle;
  const [groupMode, setGroupMode] = useState<GroupMode>('rq');
  const [copiedMode, setCopiedMode] = useState<string>('');

  // Collect all atomic notes across all papers (memoized + indexed by paperId for O(1) lookup)
  const { allNotes, notesByPaperId } = React.useMemo(() => {
    const list: FlattenedNote[] = [];
    const byPaper = new Map<string, FlattenedNote[]>();
    for (const paper of literature) {
      const bucket: FlattenedNote[] = [];
      for (const note of paper.notes || []) {
        const entry = { paper, note };
        list.push(entry);
        bucket.push(entry);
      }
      if (paper.evidenceQuote && !(paper.notes || []).some((n) => n.content === paper.evidenceQuote)) {
        const entry = {
          paper,
          note: {
            id: `legacy-${paper.id}`,
            kind: 'evidence',
            content: paper.evidenceQuote,
            rqIds: paper.rqIds,
          },
        };
        list.push(entry);
        bucket.push(entry);
      }
      byPaper.set(paper.id, bucket);
    }
    return { allNotes: list, notesByPaperId: byPaper };
  }, [literature]);

  const buildExportText = (format: 'markdown' | 'latex') => {
    const lines: string[] = [];
    if (format === 'latex') {
      lines.push('% Related Work & Literature Synthesis (generated from Shoko)');
      for (const rq of rqs) {
        lines.push(`\n\\paragraph{${rq.id}: ${rq.title}}`);
        const rqPapers = literature.filter((p) => p.rqIds?.includes(rq.id));
        for (const p of rqPapers) {
          if (p.summary) {
            lines.push(`${p.summary} \\cite{${p.citeKey}}.`);
          }
          if (p.limitations) {
            lines.push(`However, ${p.limitations}`);
          }
        }
      }
      if (allNotes.length > 0) {
        lines.push('\n% Key Notes & Evidence:');
        for (const { paper, note } of allNotes) {
          lines.push(`% [${note.kind}] ${note.content} (\\cite{${paper.citeKey}}${note.page ? `, p.${note.page}` : ''})`);
        }
      }
    } else {
      lines.push(`# Literature Synthesis — ${bundle.project.title}\n`);
      for (const p of literature) {
        lines.push(`## ${p.title} (\`${p.citeKey}\`, ${p.year})`);
        if (p.summary) lines.push(`- **Core Idea:** ${p.summary}`);
        if (p.limitations) lines.push(`- **Limitations / Gap:** ${p.limitations}`);
        const pNotes = allNotes.filter((x) => x.paper.id === p.id);
        for (const { note } of pNotes) {
          lines.push(`- **[${note.kind}]** ${note.content}${note.page ? ` (p.${note.page})` : ''}`);
          if (note.comment) lines.push(`  - *Note:* ${note.comment}`);
        }
        lines.push('');
      }
    }
    return lines.join('\n');
  };

  const handleCopy = (format: 'markdown' | 'latex') => {
    navigator.clipboard.writeText(buildExportText(format));
    setCopiedMode(format);
    setTimeout(() => setCopiedMode(''), 1800);
  };

  return (
    <div className="space-y-5">
      {/* Synthesis Toolbar */}
      <div className="flex items-center justify-between gap-3 flex-wrap pb-3 border-b border-zinc-200">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-zinc-500 mr-1">Group by:</span>
          {(
            [
              { id: 'rq', label: 'Research Question' },
              { id: 'kind', label: 'Note Type' },
              { id: 'role', label: 'Paper Role' },
            ] as { id: GroupMode; label: string }[]
          ).map((m) => (
            <button
              key={m.id}
              onClick={() => setGroupMode(m.id)}
              className={`h-7 px-2.5 rounded-md text-xs font-medium transition cursor-pointer ${
                groupMode === m.id
                  ? 'bg-zinc-900 text-white'
                  : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200/70'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => handleCopy('markdown')}
            className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-md text-xs font-medium bg-white text-zinc-700 hover:bg-zinc-50 border border-zinc-200 transition cursor-pointer"
          >
            {copiedMode === 'markdown' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedMode === 'markdown' ? 'Copied Markdown' : 'Copy Markdown'}
          </button>
          <button
            onClick={() => handleCopy('latex')}
            className="h-8 inline-flex items-center gap-1.5 px-3 rounded-md text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs transition cursor-pointer"
          >
            {copiedMode === 'latex' ? <Check className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5" />}
            {copiedMode === 'latex' ? 'Copied LaTeX Draft' : 'Copy Related Work (LaTeX)'}
          </button>
        </div>
      </div>

      {/* Mode 1: Group by Research Question */}
      {groupMode === 'rq' && (
        <div className="space-y-6">
          {[...rqs, { id: 'unassigned', title: 'General / Unassigned to RQ', description: '', status: 'open', conclusion: '' }].map(
            (rq) => {
              const rqPapers =
                rq.id === 'unassigned'
                  ? literature.filter((p) => !p.rqIds || p.rqIds.length === 0)
                  : literature.filter((p) => p.rqIds?.includes(rq.id));
              const rqNotes =
                rq.id === 'unassigned'
                  ? allNotes.filter((x) => !x.note.rqIds || x.note.rqIds.length === 0)
                  : allNotes.filter(
                      (x) => x.note.rqIds?.includes(rq.id) || x.paper.rqIds?.includes(rq.id)
                    );
              if (rqPapers.length === 0 && rqNotes.length === 0) return null;

              return (
                <section key={rq.id} className="space-y-3">
                  <div className="flex items-baseline gap-2.5">
                    {rq.id !== 'unassigned' && (
                      <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-zinc-900 text-white">
                        {rq.id}
                      </span>
                    )}
                    <h4 className="text-sm font-semibold text-zinc-950">{rq.title}</h4>
                  </div>

                  {/* Paper Takeaways Table */}
                  <div className="divide-y divide-zinc-200/80 border border-zinc-200 rounded-lg bg-white">
                    {rqPapers.map((p) => {
                      const pNotes = notesByPaperId.get(p.id) || [];
                      return (
                        <div key={p.id} className="p-3.5 space-y-2">
                          <div className="flex items-baseline justify-between gap-3">
                            <button
                              onClick={() => onSelectPaper(p)}
                              className="text-left text-[13.5px] font-semibold text-zinc-900 hover:text-blue-700 cursor-pointer"
                            >
                              {p.title}
                            </button>
                            <code className="shrink-0 font-mono text-[11px] text-zinc-500">
                              \cite&#123;{p.citeKey}&#125;
                            </code>
                          </div>

                          {p.summary && (
                            <p className="text-xs text-zinc-700">
                              <strong className="text-zinc-900">Paper Idea:</strong> {p.summary}
                            </p>
                          )}
                          {p.limitations && (
                            <p className="text-xs text-zinc-700 bg-zinc-50 border-l-2 border-zinc-400 pl-2.5 pr-2 py-1">
                              <strong className="text-zinc-900">Gap / Limitation:</strong> {p.limitations}
                            </p>
                          )}

                          {pNotes.length > 0 && (
                            <ul className="pl-4 space-y-1 list-disc text-xs text-zinc-600 pt-1">
                              {pNotes.map(({ note }) => (
                                <li key={note.id}>
                                  <span className="font-medium text-zinc-800 capitalize">[{note.kind}]</span>{' '}
                                  {note.content}
                                  {note.page && (
                                    <span className="ml-1 font-mono text-[10.5px] text-zinc-400">
                                      (p.{note.page})
                                    </span>
                                  )}
                                  {note.comment && (
                                    <span className="block text-zinc-500 italic mt-0.5">
                                      → {note.comment}
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            }
          )}
        </div>
      )}

      {/* Mode 2: Group by Note Type */}
      {groupMode === 'kind' && (
        <div className="space-y-5">
          {KIND_ORDER.map((group) => {
            const matched = allNotes.filter((x) => x.note.kind === group.id);
            if (matched.length === 0) return null;
            return (
              <section key={group.id} className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  {group.label} ({matched.length})
                </h4>
                <div className="divide-y divide-zinc-100 border border-zinc-200 rounded-lg bg-white">
                  {matched.map(({ paper, note }) => (
                    <div key={note.id} className="p-3 space-y-1">
                      <p className="text-[13px] text-zinc-800 leading-relaxed">{note.content}</p>
                      {note.comment && (
                        <p className="text-xs text-zinc-500 italic">→ {note.comment}</p>
                      )}
                      <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                        <button
                          onClick={() => onSelectPaper(paper)}
                          className="font-medium text-blue-600 hover:underline cursor-pointer"
                        >
                          {paper.citeKey}
                        </button>
                        {note.page && <span className="font-mono">p.{note.page}</span>}
                        <span className="truncate">· {paper.title}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
          {allNotes.length === 0 && (
            <div className="py-12 text-center text-sm text-zinc-400 border border-dashed border-zinc-200 rounded-lg">
              Chưa có ghi chú ý nào. Nhấn vào từng bài báo ở chế độ <strong>Papers</strong> để ghi chú hoặc đồng bộ PDF Highlights.
            </div>
          )}
        </div>
      )}

      {/* Mode 3: Group by Paper Role */}
      {groupMode === 'role' && (
        <div className="space-y-5">
          {ROLE_ORDER.map((role) => {
            const matched = literature.filter((p) => p.role === role.id);
            if (matched.length === 0) return null;
            return (
              <section key={role.id} className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  {role.label} ({matched.length})
                </h4>
                <div className="divide-y divide-zinc-200/80 border border-zinc-200 rounded-lg bg-white">
                  {matched.map((p) => (
                    <div key={p.id} className="p-3.5 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <button
                          onClick={() => onSelectPaper(p)}
                          className="text-left text-[13.5px] font-semibold text-zinc-900 hover:text-blue-700 cursor-pointer"
                        >
                          {p.title}
                        </button>
                        <code className="text-[11px] font-mono text-zinc-500 shrink-0">{p.citeKey}</code>
                      </div>
                      {p.summary && <p className="text-xs text-zinc-700">{p.summary}</p>}
                      {p.limitations && (
                        <p className="text-xs text-rose-700">Gap: {p.limitations}</p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
