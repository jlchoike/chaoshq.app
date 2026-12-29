import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { initializeApp as initializeAdminApp, getApps } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const configPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));

if (!getApps().length) {
  initializeAdminApp({
    projectId: firebaseConfig.projectId,
  });
}

const adminAuth = getAdminAuth();
const adminDb = getAdminFirestore(undefined, firebaseConfig.firestoreDatabaseId);

const app = express();
app.use(express.json({ limit: '1mb' }));

async function verifyOptionalBearer(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  if (!token) return null;
  return adminAuth.verifyIdToken(token);
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function todayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function parseRawIntake(rawInput, sourceType) {
  const text = String(rawInput || '').trim();
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  // ICS VEVENT parsing
  if (sourceType === 'ics' || text.includes('BEGIN:VEVENT')) {
    const summaryMatch = text.match(/SUMMARY:(.+)/i);
    const locationMatch = text.match(/LOCATION:(.+)/i);
    const dtStartMatch = text.match(/DTSTART[^:]*:(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/i);
    const dtEndMatch = text.match(/DTEND[^:]*:(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/i);

    const proposedDate = dtStartMatch
      ? `${dtStartMatch[1]}-${dtStartMatch[2]}-${dtStartMatch[3]}`
      : todayISO();
    const proposedStartTime = dtStartMatch && dtStartMatch[4]
      ? `${dtStartMatch[4]}:${dtStartMatch[5]}`
      : '17:00';
    const proposedEndTime = dtEndMatch && dtEndMatch[4]
      ? `${dtEndMatch[4]}:${dtEndMatch[5]}`
      : '18:00';

    return {
      actionType: 'create_event',
      proposedTitle: (summaryMatch ? summaryMatch[1].trim() : 'Imported Calendar Event').slice(0, 140),
      proposedDate,
      proposedStartTime,
      proposedEndTime,
      proposedLocation: (locationMatch ? locationMatch[1].trim() : '').slice(0, 200),
      proposedCategory: /practice|game|soccer|baseball|swim|gym/i.test(text) ? 'sports' : 'school',
      proposedChips: extractChips(text),
      confidence: 0.94,
    };
  }

  // Natural language SMS / flyer / paper snapshot parsing
  const dateMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  const timeRangeMatch = text.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*[-–to]+\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
  const singleTimeMatch = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);

  let startTime = '16:30';
  let endTime = '17:30';

  const to24 = (hStr, mStr, mer) => {
    let h = parseInt(hStr, 10);
    const m = mStr ? parseInt(mStr, 10) : 0;
    const lower = (mer || '').toLowerCase();
    if (lower === 'pm' && h < 12) h += 12;
    if (lower === 'am' && h === 12) h = 0;
    return `${pad2(Math.min(23, Math.max(0, h)))}:${pad2(Math.min(59, Math.max(0, m)))}`;
  };

  if (timeRangeMatch) {
    const endMer = timeRangeMatch[6];
    const startMer = timeRangeMatch[3] || endMer;
    startTime = to24(timeRangeMatch[1], timeRangeMatch[2], startMer);
    endTime = to24(timeRangeMatch[4], timeRangeMatch[5], endMer);
  } else if (singleTimeMatch) {
    startTime = to24(singleTimeMatch[1], singleTimeMatch[2], singleTimeMatch[3]);
    const [sh, sm] = startTime.split(':').map(Number);
    endTime = `${pad2((sh + 1) % 24)}:${pad2(sm)}`;
  }

  const locationMatch = text.match(/(?:at|@|location:)\s+([A-Za-z0-9\s.'#-]{3,60}?)(?:[.,;\n]|$)/i);
  const firstLine = (lines[0] || 'New Household Item').replace(/^(re:|fwd:|note:|sms:)\s*/i, '');
  const proposedTitle = firstLine.length > 80 ? `${firstLine.slice(0, 77)}...` : firstLine;

  let proposedCategory = 'family';
  if (/soccer|practice|game|field|coach|swim|baseball|basketball|tournament/i.test(text)) {
    proposedCategory = 'sports';
  } else if (/school|teacher|pta|science|class|bus|field trip|homework/i.test(text)) {
    proposedCategory = 'school';
  } else if (/doctor|dentist|pediatric|clinic|checkup|ortho/i.test(text)) {
    proposedCategory = 'medical';
  }

  const actionType = /moved to|rescheduled|changed to|now at/i.test(text)
    ? 'update_event'
    : 'create_event';

  return {
    actionType,
    proposedTitle: proposedTitle.slice(0, 140),
    proposedDate: dateMatch ? dateMatch[1] : todayISO(),
    proposedStartTime: startTime,
    proposedEndTime: endTime,
    proposedLocation: (locationMatch ? locationMatch[1].trim() : '').slice(0, 200),
    proposedCategory,
    proposedChips: extractChips(text),
    confidence: dateMatch || timeRangeMatch || singleTimeMatch ? 0.87 : 0.72,
  };
}

function extractChips(text) {
  const chips = [];
  if (/drive|driving|drop.?off/i.test(text)) {
    chips.push({ id: `chip-${Date.now()}-1`, type: 'driver', label: 'Driver needed', assignee: '', claimed: false });
  }
  if (/pick.?up/i.test(text)) {
    chips.push({ id: `chip-${Date.now()}-2`, type: 'pickup', label: 'Pickup coverage', assignee: '', claimed: false });
  }
  if (/snack|orange|water|treat/i.test(text)) {
    chips.push({ id: `chip-${Date.now()}-3`, type: 'snack', label: 'Team snack', assignee: '', claimed: false });
  }
  if (/carpool/i.test(text)) {
    chips.push({ id: `chip-${Date.now()}-4`, type: 'carpool', label: 'Carpool seat', assignee: '', claimed: false });
  }
  if (/bring|jersey|cleats|form|permission|uniform/i.test(text)) {
    chips.push({ id: `chip-${Date.now()}-5`, type: 'bring', label: 'Pack gear / form', assignee: '', claimed: false });
  }
  return chips;
}

app.get('/v1/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'chaoshq-api',
    timezone: process.env.HOUSEHOLD_TZ || 'America/Detroit',
    timestamp: new Date().toISOString(),
  });
});

app.post('/v1/intake/parse', async (req, res) => {
  try {
    const { rawInput, sourceType = 'sms' } = req.body || {};
    if (!rawInput || typeof rawInput !== 'string' || rawInput.trim().length < 2) {
      return res.status(400).json({ error: 'rawInput is required' });
    }
    if (req.headers.authorization) {
      await verifyOptionalBearer(req);
    }
    const parsed = parseRawIntake(rawInput, sourceType);
    return res.json({ parsed });
  } catch (err) {
    return res.status(401).json({ error: err instanceof Error ? err.message : 'Unauthorized' });
  }
});

app.post('/internal/tick', async (req, res) => {
  try {
    // Lightweight zero-noise reminder tick endpoint (Cloud Scheduler compatible)
    const snapshot = await adminDb.collection('reminder_prefs').limit(50).get();
    return res.json({
      ok: true,
      evaluatedHouseholds: snapshot.size,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Tick evaluation failed',
    });
  }
});

const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`ChaosHQ listening on http://localhost:${port}`);
});
