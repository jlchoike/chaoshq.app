import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  EyeOff,
  MapPin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ChipType,
  EventCategory,
  HouseholdEvent,
  HouseholdTask,
  LogisticsChip,
  NavTab,
  Visibility,
} from '../types';
import {
  addDays,
  formatCopyDayText,
  formatDateISO,
  formatReadableDate,
  formatShortWeekday,
  formatTime12h,
  getWeekStart,
} from '../utils/intakeParser';

interface BoardViewProps {
  mode: Extract<NavTab, 'day' | 'week' | 'month'>;
  selectedDate: string;
  onSelectDate: (isoDate: string) => void;
  onSwitchMode: (mode: Extract<NavTab, 'day' | 'week' | 'month'>) => void;
  events: HouseholdEvent[];
  tasks: HouseholdTask[];
  onCreateEvent: (draft: Omit<HouseholdEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onDeleteEvent: (eventId: string) => Promise<void>;
  onToggleChip: (event: HouseholdEvent, chipId: string) => Promise<void>;
  onAddChip: (event: HouseholdEvent, chip: Omit<LogisticsChip, 'id'>) => Promise<void>;
  onCreateTask: (draft: Omit<HouseholdTask, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onToggleTask: (task: HouseholdTask) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onToast: (msg: string) => void;
}

const CHIP_TYPES: ChipType[] = ['driver', 'pickup', 'bring', 'carpool', 'snack', 'custom'];
const CATEGORIES: EventCategory[] = ['sports', 'school', 'family', 'medical', 'work', 'errands'];

export const BoardView: React.FC<BoardViewProps> = ({
  mode,
  selectedDate,
  onSelectDate,
  onSwitchMode,
  events,
  tasks,
  onCreateEvent,
  onDeleteEvent,
  onToggleChip,
  onAddChip,
  onCreateTask,
  onToggleTask,
  onDeleteTask,
  onToast,
}) => {
  const [showEventModal, setShowEventModal] = useState(false);
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [chipModalEvent, setChipModalEvent] = useState<HouseholdEvent | null>(null);

  // Event form state
  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(selectedDate);
  const [evStart, setEvStart] = useState('17:00');
  const [evEnd, setEvEnd] = useState('18:00');
  const [evLocation, setEvLocation] = useState('');
  const [evCategory, setEvCategory] = useState<EventCategory>('family');
  const [evVisibility, setEvVisibility] = useState<Visibility>('family_shared');
  const [evNotes, setEvNotes] = useState('');

  // Task form state
  const [tTitle, setTTitle] = useState('');
  const [tDueDate, setTDueDate] = useState(selectedDate);
  const [tDueTime, setTDueTime] = useState('16:30');
  const [tEventId, setTEventId] = useState('');
  const [tOffset, setTOffset] = useState('30');
  const [tAssignee, setTAssignee] = useState('');

  // Add chip state
  const [chipType, setChipType] = useState<ChipType>('driver');
  const [chipLabel, setChipLabel] = useState('');
  const [chipAssignee, setChipAssignee] = useState('');

  const todayISO = formatDateISO(new Date());

  const dayEvents = useMemo(
    () =>
      events
        .filter((e) => e.date === selectedDate)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [events, selectedDate]
  );

  const dayTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.dueDate === selectedDate)
        .sort((a, b) => Number(a.completed) - Number(b.completed)),
    [tasks, selectedDate]
  );

  const weekDates = useMemo(() => {
    const start = getWeekStart(selectedDate);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [selectedDate]);

  const monthCells = useMemo(() => {
    const [y, m] = selectedDate.split('-').map(Number);
    const firstOfMonth = new Date(y, m - 1, 1);
    const startDow = firstOfMonth.getDay();
    const gridStart = new Date(y, m - 1, 1 - startDow);
    return Array.from({ length: 42 }, (_, idx) => {
      const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + idx);
      const iso = formatDateISO(dt);
      return {
        iso,
        dayNum: dt.getDate(),
        inMonth: dt.getMonth() === m - 1,
      };
    });
  }, [selectedDate]);

  const handleCopyDay = async () => {
    const text = formatCopyDayText(selectedDate, events, tasks, false);
    try {
      await navigator.clipboard.writeText(text);
      onToast('Copied Day summary to clipboard (private work blocks excluded).');
    } catch {
      onToast('Copy Day ready — clipboard permission unavailable in this frame.');
    }
  };

  const openNewEvent = () => {
    setEvDate(selectedDate);
    setEvTitle('');
    setEvLocation('');
    setEvNotes('');
    setShowEventModal(true);
  };

  const openNewTask = () => {
    setTDueDate(selectedDate);
    setTTitle('');
    setTEventId(dayEvents[0]?.id || '');
    setShowTaskModal(true);
  };

  const submitEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    await onCreateEvent({
      title: evTitle.trim().slice(0, 140),
      date: evDate,
      startTime: evStart,
      endTime: evEnd,
      location: evLocation.trim().slice(0, 200),
      category: evCategory,
      visibility: evVisibility,
      source: 'manual',
      logisticsChips: [],
      notes: evNotes.trim().slice(0, 600),
    });
    setShowEventModal(false);
  };

  const submitTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tTitle.trim()) return;
    await onCreateTask({
      title: tTitle.trim().slice(0, 160),
      dueDate: tDueDate,
      dueTime: tDueTime,
      eventId: tEventId,
      relativeOffsetMinutes: tEventId ? Math.max(0, Number(tOffset) || 30) : null,
      completed: false,
      assignee: tAssignee.trim().slice(0, 60),
    });
    setShowTaskModal(false);
  };

  const submitChip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chipModalEvent || !chipLabel.trim()) return;
    await onAddChip(chipModalEvent, {
      type: chipType,
      label: chipLabel.trim().slice(0, 60),
      assignee: chipAssignee.trim().slice(0, 40),
      claimed: Boolean(chipAssignee.trim()),
    });
    setChipLabel('');
    setChipAssignee('');
    setChipModalEvent(null);
  };

  const shiftRange = (delta: number) => {
    if (mode === 'day') onSelectDate(addDays(selectedDate, delta));
    else if (mode === 'week') onSelectDate(addDays(selectedDate, delta * 7));
    else {
      const [y, m] = selectedDate.split('-').map(Number);
      const next = new Date(y, m - 1 + delta, 1);
      onSelectDate(formatDateISO(next));
    }
  };

  const headerTitle =
    mode === 'day'
      ? formatReadableDate(selectedDate)
      : mode === 'week'
      ? `Week of ${formatReadableDate(weekDates[0])}`
      : new Date(
          Number(selectedDate.split('-')[0]),
          Number(selectedDate.split('-')[1]) - 1,
          1
        ).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  return (
    <section>
      <div className="section-header">
        <div>
          <h1 className="section-title">{headerTitle}</h1>
          <p className="section-subtitle">
            {mode === 'day'
              ? `${dayEvents.length} events · ${dayTasks.filter((t) => !t.completed).length} open tasks`
              : 'Household board · America/Detroit'}
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
          <div className="date-nav">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => shiftRange(-1)} aria-label="Previous">
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onSelectDate(todayISO)}
            >
              Today
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => shiftRange(1)} aria-label="Next">
              <ChevronRight size={16} />
            </button>
          </div>

          <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyDay} id="copy-day-btn">
            <Copy size={15} />
            Copy Day
          </button>

          <button type="button" className="btn btn-primary btn-sm" onClick={openNewEvent} id="add-event-btn">
            <Plus size={15} />
            Event
          </button>
        </div>
      </div>

      {mode === 'day' && (
        <div className="day-layout">
          <div className="event-list">
            {dayEvents.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: '2.25rem 1.25rem' }}>
                <Calendar size={28} style={{ color: 'var(--ink-muted)', marginBottom: '0.5rem' }} />
                <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.05rem' }}>Clear schedule for this day</h2>
                <p style={{ margin: '0 0 1rem', fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                  Add an event directly or paste an SMS/flyer into the Triage Firewall.
                </p>
                <button type="button" className="btn btn-primary btn-sm" onClick={openNewEvent}>
                  <Plus size={15} />
                  Add Event
                </button>
              </div>
            ) : (
              dayEvents.map((ev) => (
                <article key={ev.id} className="event-card">
                  <div className="event-card-top">
                    <span className="event-time-col">
                      {formatTime12h(ev.startTime)} – {formatTime12h(ev.endTime)}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span className="category-tag">{ev.category}</span>
                      {ev.visibility === 'private_busy' && (
                        <span className="category-tag private" title="Excluded from Copy Day & shared views">
                          <EyeOff size={12} />
                          Private
                        </span>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => onDeleteEvent(ev.id)}
                        aria-label={`Delete ${ev.title}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  <h2 className="event-title">{ev.title}</h2>

                  <div className="event-meta">
                    {ev.location && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem' }}>
                        <MapPin size={13} />
                        {ev.location}
                      </span>
                    )}
                    {ev.notes && <span>· {ev.notes}</span>}
                  </div>

                  <div className="chips-row">
                    {ev.logisticsChips.map((chip) => (
                      <button
                        key={chip.id}
                        type="button"
                        className={`logistics-chip ${chip.claimed ? 'claimed' : ''}`}
                        onClick={() => onToggleChip(ev, chip.id)}
                        title="Tap to toggle claimed status"
                      >
                        <span className="chip-type-label">{chip.type}</span>
                        <span>{chip.label}</span>
                        {chip.claimed ? (
                          <strong>· {chip.assignee || 'Covered'}</strong>
                        ) : (
                          <span>· Open</span>
                        )}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="add-chip-btn"
                      onClick={() => setChipModalEvent(ev)}
                    >
                      <Plus size={12} />
                      Chip
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>

          <aside className="card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>Linked & Daily Tasks</h2>
                <p style={{ margin: '0.1rem 0 0', fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                  Pinned relative to events or due today
                </p>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={openNewTask} id="add-task-btn">
                <Plus size={14} />
                Task
              </button>
            </div>

            {dayTasks.length === 0 ? (
              <p style={{ fontSize: '0.86rem', color: 'var(--ink-muted)', margin: '0.75rem 0 0' }}>
                No tasks pinned to this day yet.
              </p>
            ) : (
              <div>
                {dayTasks.map((task) => {
                  const linkedEv = events.find((e) => e.id === task.eventId);
                  return (
                    <div key={task.id} className="task-item">
                      <button
                        type="button"
                        className={`task-check ${task.completed ? 'done' : ''}`}
                        onClick={() => onToggleTask(task)}
                        aria-label={`Toggle ${task.title}`}
                      >
                        {task.completed && <Check size={13} />}
                      </button>
                      <div style={{ flex: 1 }}>
                        <div className={`task-title ${task.completed ? 'done' : ''}`} style={{ fontSize: '0.9rem', fontWeight: 500 }}>
                          {task.title}
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.25rem', alignItems: 'center' }}>
                          {linkedEv && task.relativeOffsetMinutes !== null ? (
                            <span className="offset-pill">
                              <Clock size={11} />
                              -{task.relativeOffsetMinutes}m before {linkedEv.title}
                            </span>
                          ) : task.dueTime ? (
                            <span className="offset-pill">
                              <Clock size={11} />
                              {formatTime12h(task.dueTime)}
                            </span>
                          ) : null}
                          {task.assignee && (
                            <span style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>{task.assignee}</span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => onDeleteTask(task.id)}
                        aria-label={`Delete ${task.title}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        </div>
      )}

      {mode === 'week' && (
        <div className="week-grid">
          {weekDates.map((iso) => {
            const { weekday, dayNum, monthShort } = formatShortWeekday(iso);
            const colEvents = events
              .filter((e) => e.date === iso)
              .sort((a, b) => a.startTime.localeCompare(b.startTime));
            return (
              <div key={iso} className={`week-col ${iso === todayISO ? 'is-today' : ''}`}>
                <div
                  className="week-col-header"
                  onClick={() => {
                    onSelectDate(iso);
                    onSwitchMode('day');
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>{weekday}</span>
                  <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                    {monthShort} {dayNum}
                  </span>
                </div>
                {colEvents.length === 0 ? (
                  <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', marginTop: '0.35rem' }}>—</span>
                ) : (
                  colEvents.map((ev) => {
                    const openChips = ev.logisticsChips.filter((c) => !c.claimed).length;
                    return (
                      <div
                        key={ev.id}
                        className="week-mini-event"
                        onClick={() => {
                          onSelectDate(iso);
                          onSwitchMode('day');
                        }}
                      >
                        <div className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                          {formatTime12h(ev.startTime)}
                        </div>
                        <div style={{ fontWeight: 600, marginTop: '0.1rem' }}>{ev.title}</div>
                        {openChips > 0 && (
                          <div style={{ fontSize: '0.7rem', color: 'var(--accent-amber)', marginTop: '0.2rem', fontWeight: 600 }}>
                            {openChips} open logistics {openChips === 1 ? 'chip' : 'chips'}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            );
          })}
        </div>
      )}

      {mode === 'month' && (
        <div className="card">
          <div className="month-grid">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="month-dow">
                {d}
              </div>
            ))}
            {monthCells.map((cell) => {
              const cellEvents = events.filter((e) => e.date === cell.iso);
              return (
                <div
                  key={cell.iso}
                  className={`month-cell ${cell.inMonth ? '' : 'other-month'} ${cell.iso === selectedDate ? 'selected' : ''}`}
                  onClick={() => {
                    onSelectDate(cell.iso);
                    onSwitchMode('day');
                  }}
                >
                  <span
                    className="mono"
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: cell.iso === todayISO ? 700 : 500,
                      color: cell.iso === todayISO ? 'var(--accent-triage)' : 'inherit',
                    }}
                  >
                    {cell.dayNum}
                  </span>
                  <div className="month-dot-row">
                    {cellEvents.slice(0, 4).map((ev) => (
                      <span key={ev.id} className={`month-dot ${ev.category}`} title={ev.title} />
                    ))}
                  </div>
                  {cellEvents.slice(0, 2).map((ev) => (
                    <div
                      key={ev.id}
                      style={{
                        fontSize: '0.68rem',
                        color: 'var(--ink-secondary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {ev.title}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Add Event Modal */}
      {showEventModal && (
        <div className="modal-backdrop" onClick={() => setShowEventModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Add Household Event</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowEventModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitEvent}>
              <div className="form-group">
                <label className="form-label" htmlFor="ev-title">Title</label>
                <input
                  id="ev-title"
                  className="form-input"
                  value={evTitle}
                  onChange={(e) => setEvTitle(e.target.value)}
                  placeholder="e.g., Piano Lesson, Soccer Practice"
                  maxLength={140}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="ev-date">Date</label>
                <input id="ev-date" type="date" className="form-input" value={evDate} onChange={(e) => setEvDate(e.target.value)} required />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label" htmlFor="ev-start">Start</label>
                  <input id="ev-start" type="time" className="form-input" value={evStart} onChange={(e) => setEvStart(e.target.value)} required />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="ev-end">End</label>
                  <input id="ev-end" type="time" className="form-input" value={evEnd} onChange={(e) => setEvEnd(e.target.value)} required />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="ev-loc">Location</label>
                <input
                  id="ev-loc"
                  className="form-input"
                  value={evLocation}
                  onChange={(e) => setEvLocation(e.target.value)}
                  placeholder="Field 4, Elementary Gym, etc."
                  maxLength={200}
                />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label" htmlFor="ev-cat">Category</label>
                  <select id="ev-cat" className="form-select" value={evCategory} onChange={(e) => setEvCategory(e.target.value as EventCategory)}>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="ev-vis">Visibility</label>
                  <select id="ev-vis" className="form-select" value={evVisibility} onChange={(e) => setEvVisibility(e.target.value as Visibility)}>
                    <option value="family_shared">Family Shared</option>
                    <option value="private_busy">Private Busy (hidden on Copy Day)</option>
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="ev-notes">Notes</label>
                <textarea
                  id="ev-notes"
                  className="form-textarea"
                  rows={2}
                  value={evNotes}
                  onChange={(e) => setEvNotes(e.target.value)}
                  maxLength={600}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowEventModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Event</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Task Modal */}
      {showTaskModal && (
        <div className="modal-backdrop" onClick={() => setShowTaskModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Add Linked Task</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowTaskModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitTask}>
              <div className="form-group">
                <label className="form-label" htmlFor="t-title">Task</label>
                <input
                  id="t-title"
                  className="form-input"
                  value={tTitle}
                  onChange={(e) => setTTitle(e.target.value)}
                  placeholder="Pack jersey & water bottle"
                  maxLength={160}
                  required
                />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label" htmlFor="t-date">Due Date</label>
                  <input id="t-date" type="date" className="form-input" value={tDueDate} onChange={(e) => setTDueDate(e.target.value)} required />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="t-time">Reminder Time</label>
                  <input id="t-time" type="time" className="form-input" value={tDueTime} onChange={(e) => setTDueTime(e.target.value)} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label" htmlFor="t-ev">Pin to Event (optional)</label>
                  <select id="t-ev" className="form-select" value={tEventId} onChange={(e) => setTEventId(e.target.value)}>
                    <option value="">Standalone task</option>
                    {dayEvents.map((ev) => (
                      <option key={ev.id} value={ev.id}>{ev.title}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="t-off">Minutes Before Event</label>
                  <input
                    id="t-off"
                    type="number"
                    min={0}
                    max={1440}
                    className="form-input"
                    value={tOffset}
                    onChange={(e) => setTOffset(e.target.value)}
                    disabled={!tEventId}
                  />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="t-assignee">Assignee (optional)</label>
                <input
                  id="t-assignee"
                  className="form-input"
                  value={tAssignee}
                  onChange={(e) => setTAssignee(e.target.value)}
                  placeholder="Jamie, Alex..."
                  maxLength={60}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowTaskModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Task</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Logistics Chip Modal */}
      {chipModalEvent && (
        <div className="modal-backdrop" onClick={() => setChipModalEvent(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Add Logistics Chip</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChipModalEvent(null)}>
                <X size={18} />
              </button>
            </div>
            <p style={{ margin: '0 0 0.9rem', fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
              For <strong>{chipModalEvent.title}</strong>
            </p>
            <form onSubmit={submitChip}>
              <div className="form-group">
                <label className="form-label" htmlFor="chip-type">Chip Type</label>
                <select id="chip-type" className="form-select" value={chipType} onChange={(e) => setChipType(e.target.value as ChipType)}>
                  {CHIP_TYPES.map((ct) => (
                    <option key={ct} value={ct}>{ct}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="chip-label">Details</label>
                <input
                  id="chip-label"
                  className="form-input"
                  value={chipLabel}
                  onChange={(e) => setChipLabel(e.target.value)}
                  placeholder="e.g., Pickup after practice, Orange slices"
                  maxLength={60}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="chip-assignee">Claimed By (leave blank if open)</label>
                <input
                  id="chip-assignee"
                  className="form-input"
                  value={chipAssignee}
                  onChange={(e) => setChipAssignee(e.target.value)}
                  placeholder="e.g., Jamie"
                  maxLength={40}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setChipModalEvent(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Attach Chip</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
