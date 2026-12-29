import React, { useEffect, useMemo, useState } from 'react';
import { Bell, Moon, Save, ShieldCheck } from 'lucide-react';
import type { HouseholdEvent, ReminderPreferences, TriageDiff } from '../types';
import { formatDateISO, formatTime12h, isWithinQuietHours } from '../utils/intakeParser';

interface RemindersViewProps {
  prefs: ReminderPreferences;
  events: HouseholdEvent[];
  triageDiffs: TriageDiff[];
  onSavePrefs: (updated: Omit<ReminderPreferences, 'id' | 'ownerId' | 'updatedAt'>) => Promise<void>;
}

export const RemindersView: React.FC<RemindersViewProps> = ({
  prefs,
  events,
  triageDiffs,
  onSavePrefs,
}) => {
  const [timezone, setTimezone] = useState(prefs.timezone);
  const [quietStart, setQuietStart] = useState(prefs.quietStart);
  const [quietEnd, setQuietEnd] = useState(prefs.quietEnd);
  const [morningDigestTime, setMorningDigestTime] = useState(prefs.morningDigestTime);
  const [leadMinutes, setLeadMinutes] = useState(prefs.leadMinutes);
  const [logisticsNudges, setLogisticsNudges] = useState(prefs.logisticsNudges);
  const [triageSummaryEnabled, setTriageSummaryEnabled] = useState(prefs.triageSummaryEnabled);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTimezone(prefs.timezone);
    setQuietStart(prefs.quietStart);
    setQuietEnd(prefs.quietEnd);
    setMorningDigestTime(prefs.morningDigestTime);
    setLeadMinutes(prefs.leadMinutes);
    setLogisticsNudges(prefs.logisticsNudges);
    setTriageSummaryEnabled(prefs.triageSummaryEnabled);
  }, [prefs]);

  const nowHHMM = useMemo(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }, []);

  const quietActive = isWithinQuietHours(nowHHMM, quietStart, quietEnd);

  const pendingNudges = useMemo(() => {
    const today = formatDateISO(new Date());
    const nudges: { id: string; title: string; detail: string; kind: string }[] = [];

    const pendingTriageCount = triageDiffs.filter((d) => d.status === 'pending').length;
    if (triageSummaryEnabled && pendingTriageCount > 0) {
      nudges.push({
        id: 'nudge-triage',
        title: `${pendingTriageCount} pending ${pendingTriageCount === 1 ? 'item' : 'items'} in Triage Firewall`,
        detail: `Batched for ${formatTime12h(morningDigestTime)} digest (held during quiet hours).`,
        kind: 'Triage Digest',
      });
    }

    if (logisticsNudges) {
      for (const ev of events.filter((e) => e.date >= today)) {
        const unclaimed = ev.logisticsChips.filter((c) => !c.claimed);
        if (unclaimed.length > 0) {
          nudges.push({
            id: `nudge-chip-${ev.id}`,
            title: `Unclaimed logistics for ${ev.title}`,
            detail: `${unclaimed.map((c) => `${c.type}: ${c.label}`).join(', ')} · Nudge ${leadMinutes}m before ${formatTime12h(ev.startTime)}`,
            kind: 'Logistics Gap',
          });
        }
      }
    }

    return nudges;
  }, [events, triageDiffs, leadMinutes, logisticsNudges, triageSummaryEnabled, morningDigestTime]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSavePrefs({
        timezone,
        quietStart,
        quietEnd,
        morningDigestTime,
        leadMinutes: Math.max(5, Math.min(240, Number(leadMinutes) || 30)),
        logisticsNudges,
        triageSummaryEnabled,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section>
      <div className="section-header">
        <div>
          <h1 className="section-title">Zero-Noise Reminders</h1>
          <p className="section-subtitle">
            Actionable nudges for unclaimed logistics and pending triage — never buzzing during quiet hours.
          </p>
        </div>
        <span
          className="category-tag"
          style={{
            padding: '0.35rem 0.75rem',
            background: quietActive ? 'var(--accent-slate-bg)' : 'var(--accent-sage-bg)',
            color: quietActive ? 'var(--accent-slate)' : 'var(--accent-sage)',
          }}
        >
          <Moon size={13} />
          {quietActive ? 'Quiet hours active now' : `Quiet window ${quietStart}–${quietEnd}`}
        </span>
      </div>

      <div className="day-layout">
        <form className="card" onSubmit={handleSave}>
          <h2 style={{ margin: '0 0 1rem', fontSize: '1.08rem', fontWeight: 700 }}>Quiet Hours & Cadence</h2>

          <div className="form-group">
            <label className="form-label" htmlFor="rem-tz">Household Timezone</label>
            <select id="rem-tz" className="form-select" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              <option value="America/Detroit">America/Detroit (Eastern)</option>
              <option value="America/Chicago">America/Chicago (Central)</option>
              <option value="America/Denver">America/Denver (Mountain)</option>
              <option value="America/Los_Angeles">America/Los_Angeles (Pacific)</option>
            </select>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="rem-qstart">Quiet Hours Start</label>
              <input id="rem-qstart" type="time" className="form-input" value={quietStart} onChange={(e) => setQuietStart(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="rem-qend">Quiet Hours End</label>
              <input id="rem-qend" type="time" className="form-input" value={quietEnd} onChange={(e) => setQuietEnd(e.target.value)} required />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="rem-digest">Morning Digest</label>
              <input
                id="rem-digest"
                type="time"
                className="form-input"
                value={morningDigestTime}
                onChange={(e) => setMorningDigestTime(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="rem-lead">Departure Lead (mins)</label>
              <input
                id="rem-lead"
                type="number"
                min={5}
                max={240}
                className="form-input"
                value={leadMinutes}
                onChange={(e) => setLeadMinutes(Number(e.target.value))}
                required
              />
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.65rem', fontSize: '0.9rem', cursor: 'pointer' }}>
            <input type="checkbox" checked={logisticsNudges} onChange={(e) => setLogisticsNudges(e.target.checked)} />
            Alert when driver, pickup, or snack chips remain unclaimed
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '1rem', fontSize: '0.9rem', cursor: 'pointer' }}>
            <input type="checkbox" checked={triageSummaryEnabled} onChange={(e) => setTriageSummaryEnabled(e.target.checked)} />
            Batch pending Triage Firewall items into morning digest
          </label>

          <button type="submit" className="btn btn-primary" disabled={saving} id="save-reminders-btn">
            <Save size={15} />
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
        </form>

        <aside className="card">
          <h2 style={{ margin: '0 0 0.85rem', fontSize: '1.08rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Bell size={17} />
            Pending Nudges ({pendingNudges.length})
          </h2>

          {pendingNudges.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '1.5rem 0.5rem', color: 'var(--ink-secondary)' }}>
              <ShieldCheck size={24} style={{ color: 'var(--accent-sage)', marginBottom: '0.4rem' }} />
              <div style={{ fontSize: '0.9rem', fontWeight: 600 }}>All logistics covered</div>
              <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>No nudges queued right now.</div>
            </div>
          ) : (
            pendingNudges.map((n) => (
              <div
                key={n.id}
                style={{
                  padding: '0.7rem 0',
                  borderBottom: '1px solid var(--bg-subtle)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <strong style={{ fontSize: '0.9rem' }}>{n.title}</strong>
                  <span className="category-tag">{n.kind}</span>
                </div>
                <p style={{ margin: '0.22rem 0 0', fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>{n.detail}</p>
              </div>
            ))
          )}
        </aside>
      </div>
    </section>
  );
};
