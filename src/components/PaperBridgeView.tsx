import React, { useMemo, useState } from 'react';
import { Camera, Printer, Send } from 'lucide-react';
import type { HouseholdEvent, TriageSourceType } from '../types';
import { addDays, formatReadableDate, formatShortWeekday, formatTime12h, getWeekStart } from '../utils/intakeParser';

interface PaperBridgeViewProps {
  selectedDate: string;
  events: HouseholdEvent[];
  onIngestPaperNote: (rawInput: string, sourceType: TriageSourceType) => Promise<void>;
}

export const PaperBridgeView: React.FC<PaperBridgeViewProps> = ({
  selectedDate,
  events,
  onIngestPaperNote,
}) => {
  const [counterNote, setCounterNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const weekDates = useMemo(() => {
    const start = getWeekStart(selectedDate);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [selectedDate]);

  const handleSubmitSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!counterNote.trim()) return;
    setSubmitting(true);
    try {
      await onIngestPaperNote(counterNote.trim(), 'paper_snapshot');
      setCounterNote('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section>
      <div className="section-header no-print">
        <div>
          <h1 className="section-title">Paper Bridge</h1>
          <p className="section-subtitle">
            Print a crisp weekly kitchen-counter sheet, then capture handwritten counter additions back through the Triage Firewall.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => window.print()} id="print-weekly-sheet-btn">
          <Printer size={16} />
          Print Weekly Sheet
        </button>
      </div>

      {/* Printable Weekly Sheet */}
      <div className="paper-sheet">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderBottom: '2px solid #1c1917', paddingBottom: '0.5rem' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
              ChaosHQ — Kitchen Counter Week
            </h2>
            <span style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
              Week of {formatReadableDate(weekDates[0])} · America/Detroit
            </span>
          </div>
          <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
            Write additions on ruled lines → capture to Triage
          </span>
        </div>

        <div className="paper-sheet-grid">
          {weekDates.map((iso) => {
            const { weekday, dayNum, monthShort } = formatShortWeekday(iso);
            const colEvents = events
              .filter((e) => e.date === iso && e.visibility !== 'private_busy')
              .sort((a, b) => a.startTime.localeCompare(b.startTime));

            return (
              <div key={iso} className="paper-day-box">
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #d6d3d1', paddingBottom: '0.3rem', marginBottom: '0.4rem' }}>
                    <strong style={{ fontSize: '0.84rem' }}>{weekday}</strong>
                    <span className="mono" style={{ fontSize: '0.76rem' }}>{monthShort} {dayNum}</span>
                  </div>
                  {colEvents.length === 0 ? (
                    <div style={{ fontSize: '0.74rem', color: '#78716c' }}>Open day</div>
                  ) : (
                    colEvents.map((ev) => (
                      <div key={ev.id} style={{ marginBottom: '0.45rem', fontSize: '0.76rem', lineHeight: 1.3 }}>
                        <div className="mono" style={{ fontSize: '0.68rem', color: '#57534e' }}>
                          {formatTime12h(ev.startTime)}
                        </div>
                        <div style={{ fontWeight: 700 }}>{ev.title}</div>
                        {ev.logisticsChips.length > 0 && (
                          <div style={{ fontSize: '0.68rem', color: '#44403c', marginTop: '0.12rem' }}>
                            {ev.logisticsChips.map((c) => `[${c.claimed ? 'x' : ' '}] ${c.type}: ${c.label}`).join(' · ')}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <div className="paper-ruled-lines">
                  <div style={{ fontSize: '0.64rem', color: '#78716c', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Handwritten
                  </div>
                  <div className="paper-line" />
                  <div className="paper-line" />
                  <div className="paper-line" />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Counter Snapshot Intake */}
      <div className="card no-print" style={{ marginTop: '1.25rem' }}>
        <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.08rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <Camera size={17} style={{ color: 'var(--accent-triage)' }} />
          Capture Handwritten Counter Changes
        </h2>
        <p style={{ margin: '0 0 0.85rem', fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
          Transcribe scribbles or updates from your printed sheet. They will be parsed into the Triage Firewall for one-tap review.
        </p>
        <form onSubmit={handleSubmitSnapshot}>
          <div className="form-group">
            <label className="form-label" htmlFor="paper-note-input">Handwritten counter note</label>
            <textarea
              id="paper-note-input"
              className="form-textarea"
              rows={3}
              value={counterNote}
              onChange={(e) => setCounterNote(e.target.value)}
              placeholder='e.g., "Piano recital moved to 6:30pm at Community Center — bring music binder"'
              maxLength={2000}
              required
            />
          </div>
          <button type="submit" className="btn btn-triage" disabled={submitting} id="paper-triage-submit">
            <Send size={15} />
            {submitting ? 'Sending to Triage...' : 'Send Counter Diff to Triage'}
          </button>
        </form>
      </div>
    </section>
  );
};
