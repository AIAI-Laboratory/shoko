import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2, X, Calendar, Maximize2 } from 'lucide-react';
import { DeadlineItem, Project } from '../types';
import { backdropMouseDown, useEscapeDismiss } from '../hooks/useEscapeDismiss';
import { useConfirm } from './ConfirmProvider';

interface Props {
  project: Project;
  onSaveProject: (p: Project) => Promise<void>;
}

const COLOR_OPTIONS: {
  id: string;
  label: string;
  miniCell: string;
  bar: string;
  dot: string;
}[] = [
  {
    id: 'red',
    label: 'Deadline',
    miniCell: 'bg-red-600 text-white font-semibold',
    bar: 'bg-red-600 text-white',
    dot: 'bg-red-600',
  },
  {
    id: 'amber',
    label: 'Abstract',
    miniCell: 'bg-amber-500 text-white font-semibold',
    bar: 'bg-amber-500 text-white',
    dot: 'bg-amber-500',
  },
  {
    id: 'blue',
    label: 'Experiment',
    miniCell: 'bg-blue-600 text-white font-semibold',
    bar: 'bg-blue-600 text-white',
    dot: 'bg-blue-600',
  },
  {
    id: 'emerald',
    label: 'Review',
    miniCell: 'bg-emerald-600 text-white font-semibold',
    bar: 'bg-emerald-600 text-white',
    dot: 'bg-emerald-600',
  },
];

function getColor(id: string) {
  return COLOR_OPTIONS.find((c) => c.id === id) || COLOR_OPTIONS[0];
}

function pad2(n: number) {
  return n < 10 ? `0${n}` : `${n}`;
}

function toISODate(y: number, m: number, d: number) {
  return `${y}-${pad2(m + 1)}-${pad2(d)}`;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS_SHORT = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WEEKDAYS_MED = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function buildMonthCells(year: number, month: number): (number | null)[] {
  const firstOfMonth = new Date(year, month, 1);
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export const MiniCalendar: React.FC<Props> = ({ project, onSaveProject }) => {
  const confirm = useConfirm();
  const today = new Date();
  const todayStr = toISODate(today.getFullYear(), today.getMonth(), today.getDate());

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());

  // Big calendar modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [formTitle, setFormTitle] = useState('');
  const [formColor, setFormColor] = useState('red');
  const [formNote, setFormNote] = useState('');

  useEscapeDismiss(modalOpen, () => setModalOpen(false));

  const savedDeadlines = project.deadlines || [];

  const allDeadlines = useMemo(() => {
    const list: (DeadlineItem & { isMain?: boolean })[] = [...savedDeadlines];
    if (project.deadline && !list.some((d) => d.date === project.deadline)) {
      list.push({
        id: '__main_deadline__',
        date: project.deadline,
        title: `${project.venue || 'Project'} Deadline`,
        color: 'red',
        isMain: true,
      });
    }
    return list.sort((a, b) => a.date.localeCompare(b.date));
  }, [savedDeadlines, project.deadline, project.venue]);

  const byDate = useMemo(() => {
    const map: Record<string, (DeadlineItem & { isMain?: boolean })[]> = {};
    for (const d of allDeadlines) {
      if (!map[d.date]) map[d.date] = [];
      map[d.date].push(d);
    }
    return map;
  }, [allDeadlines]);

  const cells = useMemo(() => buildMonthCells(viewYear, viewMonth), [viewYear, viewMonth]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear(viewYear - 1);
      setViewMonth(11);
    } else {
      setViewMonth(viewMonth - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear(viewYear + 1);
      setViewMonth(0);
    } else {
      setViewMonth(viewMonth + 1);
    }
  };

  const jumpToDate = (iso: string) => {
    const parts = iso.split('-').map(Number);
    if (parts.length === 3 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
      setViewYear(parts[0]);
      setViewMonth(parts[1] - 1);
    }
    setSelectedDate(iso);
  };

  const openBigCalendar = (dateStr: string) => {
    jumpToDate(dateStr);
    setFormTitle('');
    setFormNote('');
    setModalOpen(true);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDate || !formTitle.trim()) return;
    const item: DeadlineItem = {
      id: `dl-${Date.now()}`,
      date: selectedDate,
      title: formTitle.trim(),
      color: formColor,
      note: formNote.trim() || undefined,
    };
    await onSaveProject({
      ...project,
      deadlines: [...savedDeadlines, item],
    });
    setFormTitle('');
    setFormNote('');
  };

  const handleDelete = async (id: string) => {
    const item = savedDeadlines.find((d) => d.id === id);
    const ok = await confirm({
      title: `Delete deadline "${item?.title || ''}"?`,
      message: item?.date ? `Scheduled on ${item.date}.` : undefined,
    });
    if (!ok) return;
    await onSaveProject({
      ...project,
      deadlines: savedDeadlines.filter((d) => d.id !== id),
    });
  };

  const upcoming = allDeadlines.filter((d) => d.date >= todayStr).slice(0, 3);
  const selectedDayItems = byDate[selectedDate] || [];

  return (
    <>
      {/* Larger Calendar Widget on Overview */}
      <div className="w-72 shrink-0 rounded-lg border border-zinc-200 bg-white p-3.5 select-none">
        <div className="flex items-center justify-between mb-2.5">
          <button
            onClick={() => openBigCalendar(todayStr)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 hover:text-blue-600 cursor-pointer"
            title="Open Full Calendar"
          >
            <Calendar className="w-3.5 h-3.5 text-zinc-400" />
            {MONTH_FULL[viewMonth]} {viewYear}
          </button>
          <div className="flex items-center gap-0.5">
            <button
              onClick={prevMonth}
              className="p-1 text-zinc-400 hover:text-zinc-800 rounded hover:bg-zinc-100 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={nextMonth}
              className="p-1 text-zinc-400 hover:text-zinc-800 rounded hover:bg-zinc-100 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => openBigCalendar(todayStr)}
              className="p-1 text-zinc-400 hover:text-blue-600 rounded hover:bg-zinc-100 cursor-pointer"
              title="Expand calendar"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 text-center text-[10.5px] font-medium text-zinc-400 mb-1">
          {WEEKDAYS_SHORT.map((w, i) => (
            <div key={i}>{w}</div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {cells.map((day, idx) => {
            if (day === null) return <div key={idx} className="h-7" />;
            const iso = toISODate(viewYear, viewMonth, day);
            const items = byDate[iso] || [];
            const isToday = iso === todayStr;
            const primaryColor = items.length > 0 ? getColor(items[0].color) : null;
            const tooltip =
              items.length > 0
                ? items.map((x) => `${x.title} (${x.date})`).join('\n')
                : `Open calendar on ${iso}`;

            return (
              <button
                key={idx}
                onClick={() => openBigCalendar(iso)}
                title={tooltip}
                className={`h-7 w-full rounded-md text-[11.5px] tabular-nums flex items-center justify-center transition cursor-pointer ${
                  primaryColor
                    ? primaryColor.miniCell
                    : isToday
                    ? 'bg-zinc-900 text-white font-semibold'
                    : 'text-zinc-700 hover:bg-zinc-100'
                }`}
              >
                {day}
              </button>
            );
          })}
        </div>

        {upcoming.length > 0 && (
          <div className="mt-3 pt-2.5 border-t border-zinc-100 space-y-1.5">
            {upcoming.map((d) => {
              const c = getColor(d.color);
              return (
                <button
                  key={d.id}
                  onClick={() => openBigCalendar(d.date)}
                  className="w-full flex items-center justify-between gap-2 text-left hover:bg-zinc-50 rounded px-1.5 py-1 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${c.dot}`} />
                    <span className="text-xs text-zinc-700 truncate">{d.title}</span>
                  </span>
                  <span className="text-[11px] font-mono text-zinc-400 shrink-0">
                    {d.date.slice(5)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Full-Size Interactive Monthly Calendar Modal */}
      {modalOpen && (
        <div
          onMouseDown={backdropMouseDown(() => setModalOpen(false))}
          className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center z-50 p-5"
        >
          <div className="bg-white rounded-xl shadow-2xl border border-zinc-200 w-full max-w-5xl h-[82vh] flex flex-col overflow-hidden">
            {/* Modal Top Bar */}
            <div className="px-5 py-3 border-b border-zinc-200 bg-zinc-50/70 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <h3 className="text-sm font-semibold text-zinc-950">
                  {MONTH_FULL[viewMonth]} {viewYear}
                </h3>
                <div className="inline-flex items-center rounded-md border border-zinc-200 bg-white overflow-hidden">
                  <button
                    onClick={prevMonth}
                    className="h-7 px-2 text-zinc-600 hover:bg-zinc-100 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => jumpToDate(todayStr)}
                    className="h-7 px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 border-x border-zinc-200 cursor-pointer"
                  >
                    Today
                  </button>
                  <button
                    onClick={nextMonth}
                    className="h-7 px-2 text-zinc-600 hover:bg-zinc-100 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-zinc-400 hover:text-zinc-800 rounded hover:bg-zinc-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Split Body: Left = Big Calendar Grid | Right = Day Inspector & Quick Add */}
            <div className="flex-1 flex min-h-0">
              {/* Left: Full Month Grid */}
              <div className="flex-1 flex flex-col min-w-0 p-4 border-r border-zinc-200">
                <div className="grid grid-cols-7 mb-1.5">
                  {WEEKDAYS_MED.map((w) => (
                    <div
                      key={w}
                      className="text-center text-[11px] font-semibold text-zinc-500 py-1"
                    >
                      {w}
                    </div>
                  ))}
                </div>

                <div
                  className="flex-1 grid grid-cols-7 gap-1 min-h-0"
                  style={{ gridTemplateRows: `repeat(${cells.length / 7}, minmax(0, 1fr))` }}
                >
                  {cells.map((day, idx) => {
                    if (day === null) {
                      return <div key={idx} className="rounded-md bg-zinc-50/60 border border-zinc-100" />;
                    }
                    const iso = toISODate(viewYear, viewMonth, day);
                    const items = byDate[iso] || [];
                    const isToday = iso === todayStr;
                    const isSelected = iso === selectedDate;

                    return (
                      <div
                        key={idx}
                        onClick={() => setSelectedDate(iso)}
                        className={`rounded-md border p-1.5 flex flex-col gap-1 overflow-hidden cursor-pointer transition ${
                          isSelected
                            ? 'border-blue-600 bg-blue-50/20 ring-1 ring-blue-600'
                            : 'border-zinc-200/80 bg-white hover:border-zinc-300 hover:bg-zinc-50/50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`text-xs tabular-nums w-5 h-5 rounded-full flex items-center justify-center ${
                              isToday
                                ? 'bg-zinc-900 text-white font-semibold'
                                : isSelected
                                ? 'text-blue-700 font-semibold'
                                : 'text-zinc-700 font-medium'
                            }`}
                          >
                            {day}
                          </span>
                        </div>

                        <div className="space-y-0.5 overflow-y-auto">
                          {items.map((ev) => {
                            const c = getColor(ev.color);
                            return (
                              <div
                                key={ev.id}
                                className={`text-[10.5px] leading-tight px-1.5 py-0.5 rounded truncate font-medium ${c.bar}`}
                                title={`${ev.title}${ev.note ? ' — ' + ev.note : ''}`}
                              >
                                {ev.title}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right: Selected Day Panel */}
              <div className="w-80 shrink-0 flex flex-col bg-zinc-50/40 min-h-0">
                <div className="p-4 border-b border-zinc-200 space-y-3 bg-white">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-semibold text-zinc-900">Selected Date</span>
                    <span className="text-xs font-mono font-medium text-blue-600">{selectedDate}</span>
                  </div>

                  {/* Events on Selected Day */}
                  {selectedDayItems.length > 0 && (
                    <div className="space-y-1.5">
                      {selectedDayItems.map((ev) => {
                        const c = getColor(ev.color);
                        return (
                          <div
                            key={ev.id}
                            className="p-2 rounded-md border border-zinc-200 bg-zinc-50/80 flex items-start justify-between gap-2 group"
                          >
                            <div className="flex items-start gap-2 min-w-0">
                              <span className={`w-2 h-2 rounded-full mt-1 shrink-0 ${c.dot}`} />
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-zinc-900">{ev.title}</div>
                                {ev.note && (
                                  <div className="text-[11px] text-zinc-500 mt-0.5">{ev.note}</div>
                                )}
                              </div>
                            </div>
                            {!ev.isMain && (
                              <button
                                onClick={() => handleDelete(ev.id)}
                                className="opacity-0 group-hover:opacity-100 p-1 text-zinc-400 hover:text-red-600 rounded cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Quick Add Form for Selected Date */}
                  <form onSubmit={handleAdd} className="space-y-2.5 pt-1">
                    <input
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder="Add deadline for this date..."
                      className="w-full h-9 px-3 text-xs bg-white border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                      required
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      {COLOR_OPTIONS.map((c) => (
                        <button
                          type="button"
                          key={c.id}
                          onClick={() => setFormColor(c.id)}
                          className={`h-7 px-2 rounded-md text-[11px] font-medium border inline-flex items-center gap-1.5 cursor-pointer transition ${
                            formColor === c.id
                              ? 'bg-zinc-900 text-white border-zinc-900'
                              : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400'
                          }`}
                        >
                          <span className={`w-2 h-2 rounded-full ${c.dot}`} />
                          {c.label}
                        </button>
                      ))}
                    </div>
                    <input
                      value={formNote}
                      onChange={(e) => setFormNote(e.target.value)}
                      placeholder="Note (optional)"
                      className="w-full h-8 px-2.5 text-xs bg-white border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                    />
                    <button
                      type="submit"
                      className="w-full h-8 inline-flex items-center justify-center gap-1 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md shadow-xs cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add to {selectedDate}
                    </button>
                  </form>
                </div>

                {/* All Upcoming Deadlines */}
                <div className="flex-1 overflow-y-auto p-4 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    All Deadlines ({allDeadlines.length})
                  </div>
                  {allDeadlines.length === 0 ? (
                    <p className="text-xs text-zinc-400">No deadlines yet.</p>
                  ) : (
                    <div className="space-y-1">
                      {allDeadlines.map((d) => {
                        const c = getColor(d.color);
                        const active = d.date === selectedDate;
                        return (
                          <button
                            key={d.id}
                            onClick={() => jumpToDate(d.date)}
                            className={`w-full text-left px-2.5 py-2 rounded-md flex items-center justify-between gap-2 transition cursor-pointer ${
                              active ? 'bg-zinc-200/80' : 'hover:bg-zinc-200/50'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              <span className={`w-2 h-2 rounded-full shrink-0 ${c.dot}`} />
                              <span className="text-xs font-medium text-zinc-800 truncate">
                                {d.title}
                              </span>
                            </span>
                            <span className="text-[11px] font-mono text-zinc-500 shrink-0">
                              {d.date}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
