import React, { useState } from 'react';
import { CheckCircle2, GitMerge, Inbox, ShieldAlert, Sparkles, XCircle } from 'lucide-react';
import type { HouseholdEvent, TriageDiff, TriageSourceType } from '../types';
import { formatReadableDate, formatTime12h } from '../utils/intakeParser';

interface TriageViewProps {
  diffs: TriageDiff[];
  events: HouseholdEvent[];
  onIngestRaw: (rawInput: string, sourceType: TriageSourceType) => Promise<void>;
  onResolveDiff: (diff: TriageDiff, resolution: 'approved' | 'merged' | 'dismissed', targetEventId?: string) => Promise<void>;
}

const SOURCE_LABELS: Record<TriageSourceType, string> = {
  sms: 'SMS / Text Paste',
  flyer: 'Flyer / Email Text',
  ics: '.ics Feed Snippet',
  paper_snapshot: 'Paper Counter Snapshot',
};

export const TriageView: React.FC<TriageViewProps> = ({
  diffs,
  events,
  onIngestRaw,
  onResolveDiff,
}) => {
  const [sourceType, setSourceType] = useState<TriageSourceType>('sms');
  const [rawInput, setRawInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [mergeTargets, setMergeTargets] = useState<Record<string, string>>({});

  const pendingDiffs = diffs.filter((d) => d.status === 'pending');
  const resolvedDiffs = diffs.filter((d) => d.status !== 'pending').slice(0, 6);

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawInput.trim()) return;
    setSubmitting(true);
    try {
      await onIngestRaw(rawInput.trim(), sourceType);
      setRawInput('');
    } finally {
      setSubmitting(false);
    }
  };

  const loadSampleSms = () => {
    setSourceType('sms');
    setRawInput(
      'Coach Mike: Practice moved to 5:45pm-7:00pm at West Park Field 2. Please bring cleats and let us know who can cover pickup!'
    );
  };

  return (
    <section>
      <div className="section-header">
        <div>
          <h1 className="section-title">Triage Firewall</h1>
          <p className="section-subtitle">
            Every SMS paste, flyer, .ics update, or paper note lands here first — nothing touches your schedule without approval.
          </p>
        </div>
      </div>

      <div className="triage-grid">
        {/* Intake Panel */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Sparkles size={17} style={{ color: 'var(--accent-triage)' }} />
              Intake to Firewall
            </h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={loadSampleSms}>
              Try sample SMS
            </button>
          </div>

          <form onSubmit={handleIngest}>
            <div className="form-group">
              <label className="form-label" htmlFor="triage-source">Channel</label>
              <select
                id="triage-source"
                className="form-select"
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as TriageSourceType)}
              >
                {Object.entries(SOURCE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="triage-raw">Paste text, ICS block, or handwritten note</label>
              <textarea
                id="triage-raw"
                className="form-textarea"
                rows={5}
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
                placeholder="Paste a coach text, school flyer excerpt, VEVENT block, or kitchen counter note..."
                maxLength={2000}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-triage"
              style={{ width: '100%' }}
              disabled={submitting}
              id="queue-triage-btn"
            >
              <ShieldAlert size={16} />
              {submitting ? 'Parsing into Triage Queue...' : 'Parse & Queue in Triage'}
            </button>
          </form>
        </div>

        {/* Pending Queue */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 700 }}>
              Pending Review ({pendingDiffs.length})
            </h2>
          </div>

          {pendingDiffs.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '2rem 1.25rem' }}>
              <Inbox size={28} style={{ color: 'var(--accent-sage)', marginBottom: '0.5rem' }} />
              <h3 style={{ margin: '0 0 0.25rem', fontSize: '1.05rem' }}>Triage queue is clear</h3>
              <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                All incoming changes have been reviewed. Paste an SMS or paper note on the left to queue a candidate change.
              </p>
            </div>
          ) : (
            pendingDiffs.map((diff) => {
              const selectedTarget = mergeTargets[diff.id] ?? diff.targetEventId ?? '';
              return (
                <article key={diff.id} className="triage-card">
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <span className="category-tag" style={{ background: 'var(--accent-triage-bg)', color: 'var(--accent-triage)' }}>
                      {SOURCE_LABELS[diff.sourceType]}
                    </span>
                    <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                      {Math.round(diff.confidence * 100)}% parse confidence · {diff.actionType.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="raw-quote">{diff.rawInput}</div>

                  <div style={{ marginBottom: '0.9rem' }}>
                    <div style={{ fontSize: '1.05rem', fontWeight: 700 }}>{diff.proposedTitle}</div>
                    <div className="event-meta" style={{ marginTop: '0.25rem' }}>
                      <span className="mono">
                        {formatReadableDate(diff.proposedDate)} · {formatTime12h(diff.proposedStartTime)}–{formatTime12h(diff.proposedEndTime)}
                      </span>
                      {diff.proposedLocation && <span>· {diff.proposedLocation}</span>}
                    </div>
                    {diff.proposedChips.length > 0 && (
                      <div className="chips-row" style={{ marginTop: '0.55rem', paddingTop: '0.5rem' }}>
                        {diff.proposedChips.map((chip) => (
                          <span key={chip.id} className="logistics-chip" style={{ cursor: 'default' }}>
                            <span className="chip-type-label">{chip.type}</span>
                            <span>{chip.label}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {events.length > 0 && (
                    <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                      <label className="form-label" htmlFor={`merge-${diff.id}`}>
                        Merge into existing event (optional)
                      </label>
                      <select
                        id={`merge-${diff.id}`}
                        className="form-select"
                        value={selectedTarget}
                        onChange={(e) => setMergeTargets((prev) => ({ ...prev, [diff.id]: e.target.value }))}
                      >
                        <option value="">Create as new event</option>
                        {events.map((ev) => (
                          <option key={ev.id} value={ev.id}>
                            {ev.date} · {ev.title} ({formatTime12h(ev.startTime)})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <button
                      type="button"
                      className="btn btn-sage btn-sm"
                      onClick={() => onResolveDiff(diff, 'approved')}
                    >
                      <CheckCircle2 size={15} />
                      Approve as New
                    </button>
                    {selectedTarget && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => onResolveDiff(diff, 'merged', selectedTarget)}
                      >
                        <GitMerge size={15} />
                        Merge into Selected
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onResolveDiff(diff, 'dismissed')}
                    >
                      <XCircle size={15} />
                      Dismiss
                    </button>
                  </div>
                </article>
              );
            })
          )}

          {resolvedDiffs.length > 0 && (
            <div className="card" style={{ marginTop: '0.5rem' }}>
              <h3 style={{ margin: '0 0 0.65rem', fontSize: '0.92rem', color: 'var(--ink-secondary)' }}>
                Recently Resolved
              </h3>
              {resolvedDiffs.map((d) => (
                <div
                  key={d.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '0.45rem 0',
                    borderBottom: '1px solid var(--bg-subtle)',
                    fontSize: '0.84rem',
                  }}
                >
                  <span>{d.proposedTitle}</span>
                  <span className="category-tag">{d.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
