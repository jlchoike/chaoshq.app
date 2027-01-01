import React, { useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../theme';
import type {
  ChipType,
  EventCategory,
  HouseholdContact,
  HouseholdEvent,
  HouseholdMemberInfo,
  HouseholdTask,
  LogisticsChip,
  NavTab,
  TriageSourceType,
  Visibility,
} from '../types';
import {
  buildSuggestedPeople,
  getContactRoleLabel,
  isSavedContactName,
} from '../services/contactsDomain';
import {
  addDays,
  formatCopyDayText,
  formatDateISO,
  formatReadableDate,
  formatShortWeekday,
  formatTime12h,
  getEventOwnerPillStatus,
  getParticipantBadge,
  getWeekStart,
} from '../utils/schedule';
import { preparePhotoForUpload } from '../utils/imageUpload';
import { shareOrCopyText } from '../utils/pwa';
import { DateTimeInput } from '../components/DateTimeInput';
import { QuickAssignSheet } from '../components/QuickAssignSheet';

interface BoardScreenProps {
  mode: Extract<NavTab, 'day' | 'week' | 'month'>;
  selectedDate: string;
  onSelectDate: (isoDate: string) => void;
  onSwitchMode: (mode: Extract<NavTab, 'day' | 'week' | 'month'>) => void;
  events: HouseholdEvent[];
  tasks: HouseholdTask[];
  contacts?: HouseholdContact[];
  householdMembers?: HouseholdMemberInfo[];
  currentUserName?: string;
  pendingTriageCount?: number;
  onJumpToTriage?: () => void;
  onIngestRaw?: (rawInput: string, sourceType: TriageSourceType) => Promise<void>;
  onCreateRideShareLink?: (event: HouseholdEvent) => Promise<string | null>;
  onOpenContacts?: (initialName?: string) => void;
  onQuickSaveContact?: (name: string) => Promise<void>;
  onCreateEvent: (draft: Omit<HouseholdEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateEvent: (
    eventId: string,
    patch: Pick<
      HouseholdEvent,
      'title' | 'date' | 'startTime' | 'endTime' | 'location' | 'category' | 'visibility' | 'notes' | 'planOwner' | 'participants'
    >
  ) => Promise<void>;
  onUpdateEventPeople: (
    eventId: string,
    planOwner: string,
    participants: string[]
  ) => Promise<void>;
  onDeleteEvent: (eventId: string) => Promise<void>;
  onToggleChip: (event: HouseholdEvent, chipId: string) => Promise<void>;
  onAddChip: (event: HouseholdEvent, chip: Omit<LogisticsChip, 'id'>) => Promise<void>;
  onToggleRider: (event: HouseholdEvent, riderName: string) => Promise<void>;
  onCreateTask: (draft: Omit<HouseholdTask, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onToggleTask: (task: HouseholdTask) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onClearAllTasks: () => Promise<void>;
  onPushEventToCalendar: (event: HouseholdEvent) => void;
  onPushTaskToGoogleTasks: (task: HouseholdTask) => void;
  onScanPhoto?: (params: {
    imageBase64: string;
    mimeType: string;
    fileName: string;
    sourceType: TriageSourceType;
  }) => Promise<void>;
  onToast: (msg: string) => void;
}

const CHIP_TYPES: ChipType[] = ['driver', 'pickup', 'bring', 'carpool', 'snack', 'custom'];
const CATEGORIES: EventCategory[] = ['sports', 'school', 'family', 'medical', 'work', 'errands'];

function shiftTimeByMinutes(hhmm: string, deltaMinutes: number): string {
  const m = hhmm.match(/^(\d{2}):(\d{2})$/);
  if (!m) return hhmm;
  const total = Math.min(23 * 60 + 59, Math.max(0, Number(m[1]) * 60 + Number(m[2]) + deltaMinutes));
  const h = String(Math.floor(total / 60)).padStart(2, '0');
  const min = String(total % 60).padStart(2, '0');
  return `${h}:${min}`;
}

export const BoardScreen: React.FC<BoardScreenProps> = ({
  mode,
  selectedDate,
  onSelectDate,
  onSwitchMode,
  events,
  tasks,
  contacts = [],
  householdMembers = [],
  currentUserName = '',
  pendingTriageCount = 0,
  onJumpToTriage,
  onIngestRaw,
  onCreateRideShareLink,
  onOpenContacts,
  onQuickSaveContact,
  onCreateEvent,
  onUpdateEvent,
  onUpdateEventPeople,
  onDeleteEvent,
  onToggleChip,
  onAddChip,
  onToggleRider,
  onCreateTask,
  onToggleTask,
  onDeleteTask,
  onClearAllTasks,
  onPushEventToCalendar,
  onPushTaskToGoogleTasks,
  onScanPhoto,
  onToast,
}) => {
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const isMobileOneThumb = width < 960;
  const todayISO = formatDateISO(new Date());

  const [showAddSheet, setShowAddSheet] = useState(false);
  const [showMagicBar, setShowMagicBar] = useState(false);
  const [magicBarText, setMagicBarText] = useState('');
  const [magicBarBusy, setMagicBarBusy] = useState(false);
  const [quickAssignEventId, setQuickAssignEventId] = useState<string | null>(null);
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [eventMenuId, setEventMenuId] = useState<string | null>(null);
  const [showMoreEventFields, setShowMoreEventFields] = useState(false);
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [quickTaskText, setQuickTaskText] = useState('');
  const [showTaskOverflow, setShowTaskOverflow] = useState(false);
  const [chipModalEvent, setChipModalEvent] = useState<HouseholdEvent | null>(null);
  const [peopleModalEvent, setPeopleModalEvent] = useState<HouseholdEvent | null>(null);
  const scanInputRef = useRef<HTMLInputElement | null>(null);

  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(selectedDate);
  const [evStart, setEvStart] = useState('17:00');
  const [evEnd, setEvEnd] = useState('18:00');
  const [evLocation, setEvLocation] = useState('');
  const [evCategory, setEvCategory] = useState<EventCategory>('family');
  const [evVisibility, setEvVisibility] = useState<Visibility>('family_shared');
  const [evNotes, setEvNotes] = useState('');
  const [evPlanOwner, setEvPlanOwner] = useState('');
  const [evParticipants, setEvParticipants] = useState<string[]>([]);
  const [evParticipantDraft, setEvParticipantDraft] = useState('');

  const [pmOwner, setPmOwner] = useState('');
  const [pmParticipants, setPmParticipants] = useState<string[]>([]);
  const [pmDraft, setPmDraft] = useState('');

  const [tTitle, setTTitle] = useState('');
  const [tDueDate, setTDueDate] = useState(selectedDate);
  const [tDueTime, setTDueTime] = useState('16:30');
  const [tEventId, setTEventId] = useState('');
  const [tOffset, setTOffset] = useState('30');
  const [tAssignee, setTAssignee] = useState('');

  const [chipType, setChipType] = useState<ChipType>('driver');
  const [chipLabel, setChipLabel] = useState('');
  const [chipAssignee, setChipAssignee] = useState('');

  const suggestedPeople = useMemo(
    () =>
      buildSuggestedPeople({
        contacts,
        householdMembers,
        events,
        currentUserName,
      }),
    [contacts, householdMembers, events, currentUserName]
  );

  const formatPersonPillLabel = (person: { name: string; role?: HouseholdContact['role']; isSavedContact: boolean }) =>
    person.isSavedContact && person.role && person.role !== 'other'
      ? `${person.name} · ${getContactRoleLabel(person.role)}`
      : person.name;

  const addParticipantToList = (
    raw: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    const parts = raw
      .split(',')
      .map((s) => s.trim().slice(0, 60))
      .filter(Boolean);
    if (parts.length === 0) return;
    const seen = new Set(list.map((p) => p.toLowerCase()));
    const next = [...list];
    for (const p of parts) {
      if (next.length >= 20) break;
      const key = p.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        next.push(p);
      }
    }
    setter(next);
  };

  const toggleParticipantInList = (
    name: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    const key = name.toLowerCase();
    if (list.some((p) => p.toLowerCase() === key)) {
      setter(list.filter((p) => p.toLowerCase() !== key));
    } else if (list.length < 20) {
      setter([...list, name]);
    }
  };

  const dayEvents = useMemo(
    () =>
      events
        .filter((e) => e.date === selectedDate)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [events, selectedDate]
  );

  const nextPlanDate = useMemo(() => {
    const upcoming = events
      .filter((e) => e.date > selectedDate)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    if (upcoming) return upcoming.date;
    const other = events
      .filter((e) => e.date !== selectedDate)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    return other ? other.date : null;
  }, [events, selectedDate]);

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
    const first = new Date(y, m - 1, 1);
    const gridStart = new Date(y, m - 1, 1 - first.getDay());
    return Array.from({ length: 42 }, (_, idx) => {
      const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + idx);
      return {
        iso: formatDateISO(dt),
        dayNum: dt.getDate(),
        inMonth: dt.getMonth() === m - 1,
      };
    });
  }, [selectedDate]);

  const handleCopyDay = async () => {
    const text = formatCopyDayText(selectedDate, events, tasks, false);
    const outcome = await shareOrCopyText({
      title: `ChaosHQ — ${formatReadableDate(selectedDate)}`,
      text,
    });
    if (outcome === 'shared') {
      onToast("Shared today's plan (private blocks hidden).");
    } else if (outcome === 'copied') {
      onToast("Copied today's plan for texting (private blocks hidden).");
    } else if (outcome === 'failed') {
      onToast("Today's plan is ready to share.");
    }
  };

  const handleShareEvent = async (ev: HouseholdEvent) => {
    const roleLines = ev.logisticsChips.map((c) =>
      c.claimed ? `• ${c.label}: ${c.assignee || 'Covered'}` : `• ${c.label}: Still needed`
    );
    const parts = [
      `${ev.title}`,
      `${formatReadableDate(ev.date)} · ${formatTime12h(ev.startTime)} – ${formatTime12h(ev.endTime)}`,
      ev.location ? `📍 ${ev.location}` : '',
      ev.planOwner ? `Owner: ${ev.planOwner}` : '',
      ev.participants && ev.participants.length > 0 ? `Participants: ${ev.participants.join(', ')}` : '',
      ev.notes ? `Note: ${ev.notes}` : '',
      roleLines.length > 0 ? roleLines.join('\n') : '',
    ].filter(Boolean);
    const outcome = await shareOrCopyText({
      title: ev.title,
      text: parts.join('\n'),
    });
    if (outcome === 'shared') {
      onToast(`Shared "${ev.title}".`);
    } else if (outcome === 'copied') {
      onToast(`Copied "${ev.title}" to text or paste.`);
    }
  };

  const shiftRange = (delta: number) => {
    if (mode === 'day') onSelectDate(addDays(selectedDate, delta));
    else if (mode === 'week') onSelectDate(addDays(selectedDate, delta * 7));
    else {
      const [y, m] = selectedDate.split('-').map(Number);
      onSelectDate(formatDateISO(new Date(y, m - 1 + delta, 1)));
    }
  };

  const openNewEvent = () => {
    setEditingEventId(null);
    setEvDate(selectedDate);
    setEvTitle('');
    setEvStart('17:00');
    setEvEnd('18:00');
    setEvLocation('');
    setEvCategory('family');
    setEvVisibility('family_shared');
    setEvNotes('');
    setEvPlanOwner(currentUserName ? currentUserName.split(' ')[0] : '');
    setEvParticipants([]);
    setEvParticipantDraft('');
    setShowMoreEventFields(false);
    setShowEventModal(true);
  };

  const openEditEvent = (ev: HouseholdEvent) => {
    setEventMenuId(null);
    setEditingEventId(ev.id);
    setEvTitle(ev.title);
    setEvDate(ev.date);
    setEvStart(ev.startTime);
    setEvEnd(ev.endTime);
    setEvLocation(ev.location || '');
    setEvCategory(ev.category);
    setEvVisibility(ev.visibility);
    setEvNotes(ev.notes || '');
    setEvPlanOwner(ev.planOwner || '');
    setEvParticipants(ev.participants ? [...ev.participants] : []);
    setEvParticipantDraft('');
    setShowMoreEventFields(Boolean(ev.notes || ev.visibility === 'private_busy'));
    setShowEventModal(true);
  };

  const openPeopleModal = (ev: HouseholdEvent) => {
    setEventMenuId(null);
    setPeopleModalEvent(ev);
    setPmOwner(ev.planOwner || '');
    setPmParticipants(ev.participants ? [...ev.participants] : []);
    setPmDraft('');
  };

  const submitPeopleModal = async () => {
    if (!peopleModalEvent) return;
    let nextParticipants = [...pmParticipants];
    if (pmDraft.trim()) {
      const seen = new Set(nextParticipants.map((p) => p.toLowerCase()));
      for (const part of pmDraft.split(',').map((s) => s.trim().slice(0, 60)).filter(Boolean)) {
        if (nextParticipants.length >= 20) break;
        if (!seen.has(part.toLowerCase())) {
          seen.add(part.toLowerCase());
          nextParticipants.push(part);
        }
      }
    }
    const targetId = peopleModalEvent.id;
    setPeopleModalEvent(null);
    await onUpdateEventPeople(targetId, pmOwner.trim().slice(0, 60), nextParticipants);
  };

  const handleStartTimeChange = (nextStart: string) => {
    setEvStart(nextStart);
    if (/^\d{2}:\d{2}$/.test(nextStart)) {
      setEvEnd(shiftTimeByMinutes(nextStart, 60));
    }
  };

  const openNewTask = () => {
    setTDueDate(selectedDate);
    setTTitle('');
    setTEventId(dayEvents[0]?.id || '');
    setShowTaskModal(true);
  };

  const submitEvent = async () => {
    if (!evTitle.trim()) return;
    let finalParticipants = [...evParticipants];
    if (evParticipantDraft.trim()) {
      const seen = new Set(finalParticipants.map((p) => p.toLowerCase()));
      for (const part of evParticipantDraft.split(',').map((s) => s.trim().slice(0, 60)).filter(Boolean)) {
        if (finalParticipants.length >= 20) break;
        if (!seen.has(part.toLowerCase())) {
          seen.add(part.toLowerCase());
          finalParticipants.push(part);
        }
      }
    }
    const payload = {
      title: evTitle.trim().slice(0, 140),
      date: evDate,
      startTime: evStart,
      endTime: evEnd,
      location: evLocation.trim().slice(0, 200),
      category: evCategory,
      visibility: evVisibility,
      notes: evNotes.trim().slice(0, 600),
      planOwner: evPlanOwner.trim().slice(0, 60),
      participants: finalParticipants,
    };
    if (editingEventId) {
      await onUpdateEvent(editingEventId, payload);
    } else {
      await onCreateEvent({
        ...payload,
        source: 'manual',
        logisticsChips: [],
      });
    }
    setEditingEventId(null);
    setShowEventModal(false);
  };

  const submitTask = async () => {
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

  const submitChip = async () => {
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

  const quickAssignEvent = useMemo(
    () => (quickAssignEventId ? events.find((e) => e.id === quickAssignEventId) || null : null),
    [events, quickAssignEventId]
  );

  const openGapsCount = useMemo(() => {
    const scopeEvents =
      mode === 'week'
        ? events.filter((e) => weekDates.includes(e.date))
        : dayEvents;
    return scopeEvents.filter(
      (ev) => getEventOwnerPillStatus(ev, events).kind !== 'claimed'
    ).length;
  }, [mode, events, weekDates, dayEvents]);

  const ownerDisplayName = (currentUserName || '').trim().split(/\s+/)[0] || 'Me';

  // Deterministic zero-AI claim: flips amber -> teal
  const handleClaimEvent = async (ev: HouseholdEvent) => {
    const openChips = ev.logisticsChips.filter((c) => !c.claimed);
    for (const chip of openChips) {
      await onToggleChip(ev, chip.id);
    }
    if (!ev.sharedToken && ev.planOwner !== ownerDisplayName) {
      await onUpdateEventPeople(ev.id, ownerDisplayName, ev.participants || []);
    }
    onToast(`You've got "${ev.title}".`);
  };

  // Deterministic zero-AI release: flips teal -> amber (? Ride)
  const handleReleaseEvent = async (ev: HouseholdEvent) => {
    const claimedChips = ev.logisticsChips.filter((c) => c.claimed);
    for (const chip of claimedChips) {
      await onToggleChip(ev, chip.id);
    }
    if (!ev.sharedToken) {
      if (ev.logisticsChips.length === 0) {
        await onAddChip(ev, {
          type: 'driver',
          label: 'Ride needed',
          assignee: '',
          claimed: false,
        });
      }
      if (ev.planOwner) {
        await onUpdateEventPeople(ev.id, '', ev.participants || []);
      }
    }
    onToast(`Marked "${ev.title}" as needing help.`);
  };

  // Deterministic zero-AI split into Drop-off / Pickup legs
  const handleSplitInOut = async (ev: HouseholdEvent) => {
    if (ev.sharedToken) return;
    const hasDriver = ev.logisticsChips.some((c) => c.type === 'driver');
    const hasPickup = ev.logisticsChips.some((c) => c.type === 'pickup');
    if (!hasDriver) {
      await onAddChip(ev, {
        type: 'driver',
        label: 'Drop-off (In)',
        assignee: '',
        claimed: false,
      });
    }
    if (!hasPickup) {
      await onAddChip(ev, {
        type: 'pickup',
        label: 'Pickup (Out)',
        assignee: '',
        claimed: false,
      });
    }
  };

  // Creates a /share/[token] Magic Link when available and opens native OS Share Sheet
  const handleShareRideLink = async (ev: HouseholdEvent) => {
    let shareUrl = '';
    if (onCreateRideShareLink) {
      const sharePath = await onCreateRideShareLink(ev);
      if (sharePath) {
        const origin =
          Platform.OS === 'web' && typeof window !== 'undefined'
            ? window.location.origin
            : 'https://chaoshq.app';
        shareUrl = `${origin}${sharePath}`;
      }
    }
    if (shareUrl) {
      const outcome = await shareOrCopyText({
        title: `Ride help: ${ev.title}`,
        text: `Can you cover ${ev.title} on ${formatReadableDate(ev.date)} at ${formatTime12h(ev.startTime)}? No login needed:\n${shareUrl}`,
      });
      onToast(
        outcome === 'shared'
          ? 'Shared ride link!'
          : 'Copied ride link — paste into SMS or WhatsApp.'
      );
      return;
    }
    await handleShareEvent(ev);
  };

  // Deterministic zero-AI Quick Chip: Need Ride
  const handleQuickNeedRide = async () => {
    const scope =
      mode === 'week'
        ? events
            .filter((e) => weekDates.includes(e.date))
            .sort((a, b) =>
              a.date !== b.date ? a.date.localeCompare(b.date) : a.startTime.localeCompare(b.startTime)
            )
        : dayEvents;
    const candidate =
      scope.find((ev) => !ev.sharedToken && getEventOwnerPillStatus(ev, events).kind === 'claimed') ||
      scope.find((ev) => !ev.sharedToken);
    if (!candidate) {
      setShowMagicBar(true);
      onToast('No event yet — add one in the Magic Bar.');
      return;
    }
    await handleReleaseEvent(candidate);
  };

  // Deterministic zero-AI Quick Chip: I Can Drive
  const handleQuickICanDrive = async () => {
    const scope =
      mode === 'week'
        ? events
            .filter((e) => weekDates.includes(e.date))
            .sort((a, b) =>
              a.date !== b.date ? a.date.localeCompare(b.date) : a.startTime.localeCompare(b.startTime)
            )
        : dayEvents;
    const openEvent = scope.find(
      (ev) => getEventOwnerPillStatus(ev, events).kind !== 'claimed'
    );
    if (!openEvent) {
      onToast('All rides are covered — nothing open to claim.');
      return;
    }
    await handleClaimEvent(openEvent);
  };

  // Magic Bar (+ Add) submits raw text to Triage Firewall (pending, never auto-mutates Calendar)
  const handleSubmitMagicBar = async () => {
    const trimmed = magicBarText.trim();
    if (!trimmed || magicBarBusy) return;
    if (!onIngestRaw) {
      setShowMagicBar(false);
      openNewEvent();
      setEvTitle(trimmed.slice(0, 140));
      return;
    }
    setMagicBarBusy(true);
    try {
      await onIngestRaw(trimmed, 'sms');
      setMagicBarText('');
      setShowMagicBar(false);
    } finally {
      setMagicBarBusy(false);
    }
  };

  // Collapsed 3-element mobile event card matching OneThumbWeekMobile.html:
  // 1) Time (tabular mono) + semibold Title
  // 2) Tiny circular participant initial dot
  // 3) Single >= 44px tappable owner/status pill (? Ride / Jamie / ! Conflict)
  const renderOneThumbCard = (ev: HouseholdEvent) => {
    const badge = getParticipantBadge(ev);
    const pill = getEventOwnerPillStatus(ev, events);
    const pillBg =
      pill.kind === 'conflict'
        ? COLORS.errorBg
        : pill.kind === 'needs_ride'
        ? COLORS.amberBg
        : COLORS.sageContainer;
    const pillFg =
      pill.kind === 'conflict'
        ? COLORS.onErrorContainer
        : pill.kind === 'needs_ride'
        ? COLORS.amberInk
        : COLORS.onSageContainer;

    return (
      <View key={ev.id} style={styles.oneThumbCard}>
        <Pressable
          style={styles.oneThumbCardLeft}
          onPress={() => setQuickAssignEventId(ev.id)}
          accessibilityRole="button"
          accessibilityLabel={`${ev.title} at ${formatTime12h(ev.startTime)}`}
        >
          <Text style={styles.oneThumbTime}>{formatTime12h(ev.startTime)}</Text>
          <Text style={styles.oneThumbTitle} numberOfLines={1}>
            {ev.title}
          </Text>
        </Pressable>

        <View style={styles.oneThumbCardRight}>
          <View
            style={[styles.participantDot, { backgroundColor: badge.color }]}
            accessibilityLabel={badge.name}
          >
            <Text style={styles.participantDotText}>{badge.initial}</Text>
          </View>
          <Pressable
            style={[styles.ownerStatusPill, { backgroundColor: pillBg }]}
            onPress={() => setQuickAssignEventId(ev.id)}
            accessibilityRole="button"
            accessibilityLabel={`${ev.title} status ${pill.label}. Tap to quick assign.`}
          >
            <Text style={[styles.ownerStatusPillText, { color: pillFg }]} numberOfLines={1}>
              {pill.label}
            </Text>
          </Pressable>
        </View>
      </View>
    );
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
    <View style={[styles.container, isMobileOneThumb && (mode === 'day' || mode === 'week') && { paddingBottom: 88 }]}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 200 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <Text style={styles.pageTitle}>{headerTitle}</Text>
            {width < 960 && (
              <View style={styles.modeSwitcher} accessibilityRole="tablist">
                {(
                  [
                    { id: 'day', label: 'Day' },
                    { id: 'week', label: 'Week' },
                    { id: 'month', label: 'Month' },
                  ] as const
                ).map((item) => {
                  const active = mode === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      style={[styles.modePill, active && styles.modePillActive]}
                      onPress={() => onSwitchMode(item.id)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                    >
                      <Text style={[styles.modePillText, active && styles.modePillTextActive]}>
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
            <View
              style={[
                styles.readinessPill,
                openGapsCount === 0 && { backgroundColor: COLORS.sageContainer },
              ]}
            >
              <View
                style={[
                  styles.readinessDot,
                  { backgroundColor: openGapsCount > 0 ? COLORS.amber : COLORS.sage },
                ]}
              />
              <Text
                style={[
                  styles.readinessPillText,
                  openGapsCount === 0 && { color: COLORS.onSageContainer },
                ]}
              >
                {openGapsCount === 0
                  ? 'All covered'
                  : `${openGapsCount} ${openGapsCount === 1 ? 'gap' : 'gaps'} left`}
              </Text>
            </View>
            {pendingTriageCount > 0 && onJumpToTriage && (
              <Pressable style={styles.triageJumpPill} onPress={onJumpToTriage}>
                <Text style={styles.triageJumpText}>{pendingTriageCount} in Triage</Text>
                <Ionicons name="arrow-forward" size={13} color={COLORS.primary} />
              </Pressable>
            )}
          </View>
        </View>

        <View style={styles.actionRow}>
          <View style={styles.dateNav}>
            <Pressable style={styles.iconBtn} onPress={() => shiftRange(-1)}>
              <Ionicons name="chevron-back" size={16} color={COLORS.inkPrimary} />
            </Pressable>
            <Pressable style={styles.todayBtn} onPress={() => onSelectDate(todayISO)}>
              <Text style={styles.todayBtnText}>Today</Text>
            </Pressable>
            <Pressable style={styles.iconBtn} onPress={() => shiftRange(1)}>
              <Ionicons name="chevron-forward" size={16} color={COLORS.inkPrimary} />
            </Pressable>
          </View>

          <Pressable style={styles.secondaryBtn} onPress={handleCopyDay}>
            <Ionicons name="share-outline" size={15} color={COLORS.inkPrimary} />
            <Text style={styles.secondaryBtnText}>Share Day</Text>
          </Pressable>

          {!isMobileOneThumb && (
            <Pressable style={styles.primaryBtn} onPress={() => setShowAddSheet(true)}>
              <Ionicons name="add" size={16} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Add</Text>
            </Pressable>
          )}
        </View>
      </View>

      {mode === 'day' && (
        <View style={[styles.dayLayout, isWide && styles.dayLayoutWide]}>
          <View style={{ flex: 1.5, gap: 10 }}>
            {dayEvents.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="calendar-outline" size={28} color={COLORS.inkMuted} />
                <Text style={styles.emptyTitle}>Nothing planned yet</Text>
                <Text style={styles.emptyBody}>
                  Tap + Add to drop in a plan, or forward texts and flyers to your Inbox.
                </Text>
                <View style={styles.emptyActionsRow}>
                  <Pressable style={styles.primaryBtn} onPress={() => setShowMagicBar(true)}>
                    <Ionicons name="add" size={16} color="#FFFFFF" />
                    <Text style={styles.primaryBtnText}>Add a Plan</Text>
                  </Pressable>
                  {nextPlanDate && (
                    <Pressable
                      style={styles.secondaryBtn}
                      onPress={() => onSelectDate(nextPlanDate)}
                    >
                      <Ionicons name="arrow-forward-outline" size={15} color={COLORS.inkPrimary} />
                      <Text style={styles.secondaryBtnText}>
                        Next: {formatReadableDate(nextPlanDate)}
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            ) : isMobileOneThumb ? (
              dayEvents.map((ev) => renderOneThumbCard(ev))
            ) : (
              dayEvents.map((ev) => {
                const menuOpen = eventMenuId === ev.id;
                return (
                <View key={ev.id} style={styles.eventCard}>
                  <View style={styles.eventTopRow}>
                    <View style={styles.timePill}>
                      <Text style={styles.timePillText}>
                        {formatTime12h(ev.startTime)} – {formatTime12h(ev.endTime)}
                      </Text>
                    </View>
                    <View style={styles.tagRow}>
                      <View style={styles.catBadge}>
                        <Text style={styles.catBadgeText}>{ev.category}</Text>
                      </View>
                      {ev.sharedToken && (
                        <View style={[styles.catBadge, { backgroundColor: COLORS.sageBg, borderColor: COLORS.sageBorder, borderWidth: 1 }]}>
                          <Text style={[styles.catBadgeText, { color: COLORS.sage }]}>
                            Shared · {ev.sharedGroupLabel || 'Carpool'}
                          </Text>
                        </View>
                      )}
                      {ev.visibility === 'private_busy' && (
                        <View style={styles.privateBadge}>
                          <Ionicons name="eye-off-outline" size={12} color={COLORS.inkSecondary} />
                          <Text style={styles.catBadgeText}>Busy (hidden)</Text>
                        </View>
                      )}
                      <Pressable
                        style={styles.iconBtn}
                        onPress={() => setEventMenuId(menuOpen ? null : ev.id)}
                        accessibilityLabel={`More actions for ${ev.title}`}
                      >
                        <Ionicons name="ellipsis-horizontal" size={16} color={COLORS.inkSecondary} />
                      </Pressable>
                    </View>
                  </View>

                  {menuOpen && (
                    <View style={styles.eventActionBar}>
                      {!ev.sharedToken && (
                        <Pressable style={styles.eventActionPill} onPress={() => openEditEvent(ev)}>
                          <Ionicons name="create-outline" size={14} color={COLORS.primary} />
                          <Text style={[styles.eventActionText, { color: COLORS.primary }]}>Edit</Text>
                        </Pressable>
                      )}
                      {!ev.sharedToken && (
                        <Pressable style={styles.eventActionPill} onPress={() => openPeopleModal(ev)}>
                          <Ionicons name="people-outline" size={14} color={COLORS.slate} />
                          <Text style={[styles.eventActionText, { color: COLORS.slate }]}>Owner &amp; People</Text>
                        </Pressable>
                      )}
                      <Pressable
                        style={styles.eventActionPill}
                        onPress={() => {
                          setEventMenuId(null);
                          void handleShareEvent(ev);
                        }}
                      >
                        <Ionicons name="share-outline" size={14} color={COLORS.inkPrimary} />
                        <Text style={styles.eventActionText}>Share</Text>
                      </Pressable>
                      <Pressable
                        style={styles.eventActionPill}
                        onPress={() => {
                          setEventMenuId(null);
                          onPushEventToCalendar(ev);
                        }}
                      >
                        <Ionicons name="cloud-upload-outline" size={14} color={COLORS.slate} />
                        <Text style={styles.eventActionText}>Google Cal</Text>
                      </Pressable>
                      {!ev.sharedToken && (
                        <Pressable
                          style={styles.eventActionPill}
                          onPress={() => {
                            setEventMenuId(null);
                            void onDeleteEvent(ev.id);
                          }}
                        >
                          <Ionicons name="trash-outline" size={14} color={COLORS.error} />
                          <Text style={[styles.eventActionText, { color: COLORS.error }]}>Delete</Text>
                        </Pressable>
                      )}
                    </View>
                  )}

                  <Text style={styles.eventTitle}>{ev.title}</Text>

                  {(ev.location || ev.notes) ? (
                    <Text style={styles.eventMeta}>
                      {ev.location ? `📍 ${ev.location}` : ''}
                      {ev.location && ev.notes ? '  ·  ' : ''}
                      {ev.notes || ''}
                    </Text>
                  ) : null}

                  {(ev.planOwner || (ev.participants && ev.participants.length > 0)) && (
                    <View style={[styles.chipsRow, { marginTop: 8 }]}>
                      {ev.planOwner ? (
                        <Pressable
                          style={[styles.chip, { backgroundColor: COLORS.slateBg, borderColor: COLORS.slateBorder }]}
                          onPress={() => {
                            if (!ev.sharedToken) openPeopleModal(ev);
                          }}
                          disabled={Boolean(ev.sharedToken)}
                        >
                          <Ionicons name="person-circle-outline" size={13} color={COLORS.slate} />
                          <Text style={[styles.chipLabel, { color: COLORS.slate }]}>
                            Owner: {ev.planOwner}
                          </Text>
                        </Pressable>
                      ) : null}
                      {(ev.participants || []).map((person) => (
                        <Pressable
                          key={person}
                          style={[styles.chip, { backgroundColor: COLORS.subtle, borderColor: COLORS.borderSubtle }]}
                          onPress={() => {
                            if (!ev.sharedToken) openPeopleModal(ev);
                          }}
                          disabled={Boolean(ev.sharedToken)}
                        >
                          <Ionicons name="people-outline" size={12} color={COLORS.inkSecondary} />
                          <Text style={[styles.chipLabel, { color: COLORS.inkSecondary }]}>{person}</Text>
                        </Pressable>
                      ))}
                    </View>
                  )}

                  {ev.riders && ev.riders.length > 0 && (
                    <View style={{ marginTop: 8, gap: 5 }}>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: COLORS.inkMuted, letterSpacing: 0.5 }}>
                        {Number(ev.startTime.split(':')[0] || '12') < 12 ? 'AM DROP-OFF RIDERS' : 'PM PICK-UP RIDERS'} ({ev.riders.filter((r) => r.riding).length}/{ev.riders.length} riding)
                      </Text>
                      <View style={styles.chipsRow}>
                        {ev.riders.map((rider) => (
                          <Pressable
                            key={rider.name}
                            style={[
                              styles.chip,
                              rider.riding
                                ? { backgroundColor: COLORS.slateBg, borderColor: COLORS.slateBorder }
                                : { backgroundColor: COLORS.subtle, borderColor: COLORS.borderSubtle },
                            ]}
                            onPress={() => onToggleRider(ev, rider.name)}
                          >
                            <Ionicons
                              name={rider.riding ? 'checkmark-circle' : 'close-circle-outline'}
                              size={13}
                              color={rider.riding ? COLORS.slate : COLORS.inkMuted}
                            />
                            <Text
                              style={[
                                styles.chipLabel,
                                rider.riding
                                  ? { color: COLORS.slate }
                                  : { color: COLORS.inkMuted, textDecorationLine: 'line-through' },
                              ]}
                            >
                              {rider.name}
                              {!rider.riding ? ' · Not riding' : ''}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  )}

                  <View style={styles.chipsRow}>
                    {ev.logisticsChips.map((chip) => (
                      <Pressable
                        key={chip.id}
                        style={[styles.chip, chip.claimed && styles.chipClaimed]}
                        onPress={() => onToggleChip(ev, chip.id)}
                      >
                        <Text style={[styles.chipType, chip.claimed && styles.chipTextClaimed]}>
                          {chip.type.toUpperCase()}
                        </Text>
                        <Text style={[styles.chipLabel, chip.claimed && styles.chipTextClaimed]}>
                          {chip.label} · {chip.claimed ? `${chip.assignee || 'Someone'}'s on it` : 'Needs someone'}
                        </Text>
                      </Pressable>
                    ))}
                    {!ev.sharedToken && (
                      <>
                        <Pressable style={styles.addChipBtn} onPress={() => setChipModalEvent(ev)}>
                          <Ionicons name="add" size={13} color={COLORS.inkMuted} />
                          <Text style={styles.addChipText}>Pitch In</Text>
                        </Pressable>
                        <Pressable style={styles.addChipBtn} onPress={() => openPeopleModal(ev)}>
                          <Ionicons name="people-outline" size={13} color={COLORS.inkMuted} />
                          <Text style={styles.addChipText}>
                            {ev.planOwner || (ev.participants && ev.participants.length > 0)
                              ? 'Edit People'
                              : 'Owner & People'}
                          </Text>
                        </Pressable>
                      </>
                    )}
                  </View>
                </View>
                );
              })
            )}
          </View>

          <View style={[styles.card, isWide && { flex: 1 }]}>
            <View style={styles.cardHeaderRow}>
              <View>
                <Text style={styles.cardTitle}>Don't Forget</Text>
                <Text style={styles.cardSubtitle}>Prep &amp; reminders for today</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                <Pressable
                  style={styles.iconBtn}
                  onPress={openNewTask}
                  accessibilityLabel="Add detailed reminder with time"
                >
                  <Ionicons name="options-outline" size={16} color={COLORS.inkSecondary} />
                </Pressable>
                {tasks.length > 0 && (
                  <Pressable
                    style={styles.iconBtn}
                    onPress={() => setShowTaskOverflow((v) => !v)}
                    accessibilityLabel="More reminder actions"
                  >
                    <Ionicons name="ellipsis-horizontal" size={16} color={COLORS.inkSecondary} />
                  </Pressable>
                )}
              </View>
            </View>

            {showTaskOverflow && tasks.length > 0 && (
              <View style={styles.overflowMenuBar}>
                <Text style={{ fontSize: 12, color: COLORS.inkSecondary, flex: 1 }}>
                  Manage all {tasks.length} {tasks.length === 1 ? 'reminder' : 'reminders'}
                </Text>
                <Pressable
                  style={[styles.secondaryBtn, { borderColor: COLORS.triageBorder, paddingVertical: 5, paddingHorizontal: 10 }]}
                  onPress={() => {
                    setShowTaskOverflow(false);
                    void onClearAllTasks();
                  }}
                >
                  <Ionicons name="trash-outline" size={13} color={COLORS.triage} />
                  <Text style={[styles.secondaryBtnText, { color: COLORS.triage, fontSize: 12 }]}>
                    Clear All ({tasks.length})
                  </Text>
                </Pressable>
              </View>
            )}

            {dayTasks.length === 0 ? (
              <Text style={styles.mutedText}>Nothing on today's Don't Forget list.</Text>
            ) : (
              dayTasks.map((task) => {
                const linkedEv = events.find((e) => e.id === task.eventId);
                return (
                  <View key={task.id} style={styles.taskRow}>
                    <Pressable
                      style={[styles.checkbox, task.completed && styles.checkboxDone]}
                      onPress={() => onToggleTask(task)}
                    >
                      {task.completed && <Ionicons name="checkmark" size={13} color="#FFFFFF" />}
                    </Pressable>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.taskTitle, task.completed && styles.taskDone]}>
                        {task.title}
                      </Text>
                      <View style={styles.taskMetaRow}>
                        {linkedEv && task.relativeOffsetMinutes !== null ? (
                          <View style={styles.offsetPill}>
                            <Text style={styles.offsetPillText}>
                              {task.relativeOffsetMinutes} min before {linkedEv.title}
                            </Text>
                          </View>
                        ) : task.dueTime ? (
                          <View style={styles.offsetPill}>
                            <Text style={styles.offsetPillText}>{formatTime12h(task.dueTime)}</Text>
                          </View>
                        ) : null}
                        {task.assignee ? <Text style={styles.mutedSmall}>{task.assignee}</Text> : null}
                      </View>
                    </View>
                    <Pressable
                      style={styles.iconBtn}
                      onPress={() => onPushTaskToGoogleTasks(task)}
                      accessibilityLabel={`Add ${task.title} to Google Tasks`}
                    >
                      <Ionicons name="cloud-upload-outline" size={14} color={COLORS.slate} />
                    </Pressable>
                    <Pressable style={styles.iconBtn} onPress={() => onDeleteTask(task.id)}>
                      <Ionicons name="trash-outline" size={14} color={COLORS.inkMuted} />
                    </Pressable>
                  </View>
                );
              })
            )}

            <View style={styles.quickTaskRow}>
              <TextInput
                style={styles.quickTaskInput}
                value={quickTaskText}
                onChangeText={setQuickTaskText}
                placeholder="Add a quick reminder..."
                maxLength={160}
                returnKeyType="done"
                onSubmitEditing={async () => {
                  const text = quickTaskText.trim();
                  if (!text) return;
                  setQuickTaskText('');
                  await onCreateTask({
                    title: text,
                    dueDate: selectedDate,
                    dueTime: '',
                    eventId: '',
                    relativeOffsetMinutes: null,
                    completed: false,
                    assignee: '',
                  });
                }}
              />
              <Pressable
                style={[styles.quickTaskBtn, !quickTaskText.trim() && { opacity: 0.45 }]}
                disabled={!quickTaskText.trim()}
                onPress={async () => {
                  const text = quickTaskText.trim();
                  if (!text) return;
                  setQuickTaskText('');
                  await onCreateTask({
                    title: text,
                    dueDate: selectedDate,
                    dueTime: '',
                    eventId: '',
                    relativeOffsetMinutes: null,
                    completed: false,
                    assignee: '',
                  });
                }}
                accessibilityLabel="Save quick reminder"
              >
                <Ionicons name="add" size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        </View>
      )}

      {mode === 'week' && (
        isMobileOneThumb ? (
          <View style={{ gap: 18 }}>
            {weekDates.map((iso) => {
              const { weekday, dayNum, monthShort } = formatShortWeekday(iso);
              const colEvents = events
                .filter((e) => e.date === iso)
                .sort((a, b) => a.startTime.localeCompare(b.startTime));
              if (colEvents.length === 0 && iso !== todayISO && iso !== selectedDate) {
                return null;
              }
              return (
                <View key={iso} style={{ gap: 8 }}>
                  <Pressable
                    style={styles.oneThumbDayHeader}
                    onPress={() => {
                      onSelectDate(iso);
                      onSwitchMode('day');
                    }}
                  >
                    <Text style={styles.oneThumbDayHeading}>
                      {weekday}, {monthShort} {dayNum}
                    </Text>
                    {iso === todayISO && (
                      <View style={styles.todayChip}>
                        <Text style={styles.todayChipText}>Today</Text>
                      </View>
                    )}
                  </Pressable>
                  {colEvents.length === 0 ? (
                    <Text style={styles.mutedSmall}>No plans yet</Text>
                  ) : (
                    colEvents.map((ev) => renderOneThumbCard(ev))
                  )}
                </View>
              );
            })}
          </View>
        ) : (
        <View style={styles.weekGrid}>
          {weekDates.map((iso) => {
            const { weekday, dayNum, monthShort } = formatShortWeekday(iso);
            const colEvents = events
              .filter((e) => e.date === iso)
              .sort((a, b) => a.startTime.localeCompare(b.startTime));
            return (
              <View key={iso} style={[styles.weekCol, iso === todayISO && styles.weekColToday]}>
                <Pressable
                  style={styles.weekColHeader}
                  onPress={() => {
                    onSelectDate(iso);
                    onSwitchMode('day');
                  }}
                >
                  <Text style={styles.weekDayLabel}>{weekday}</Text>
                  <Text style={styles.weekDateLabel}>
                    {monthShort} {dayNum}
                  </Text>
                </Pressable>
                {colEvents.length === 0 ? (
                  <Text style={styles.mutedSmall}>—</Text>
                ) : (
                  colEvents.map((ev) => {
                    const openChips = ev.logisticsChips.filter((c) => !c.claimed).length;
                    return (
                      <Pressable
                        key={ev.id}
                        style={styles.weekMiniCard}
                        onPress={() => {
                          onSelectDate(iso);
                          onSwitchMode('day');
                        }}
                      >
                        <Text style={styles.weekMiniTime}>{formatTime12h(ev.startTime)}</Text>
                        <Text style={styles.weekMiniTitle}>{ev.title}</Text>
                        {openChips > 0 && (
                          <Text style={styles.openChipHint}>
                            {openChips} still open
                          </Text>
                        )}
                      </Pressable>
                    );
                  })
                )}
              </View>
            );
          })}
        </View>
        )
      )}

      {mode === 'month' && (
        <View style={styles.card}>
          <View style={styles.monthDowRow}>
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <Text key={d} style={styles.monthDowText}>
                {d}
              </Text>
            ))}
          </View>
          <View style={styles.monthGrid}>
            {monthCells.map((cell) => {
              const cellEvents = events.filter((e) => e.date === cell.iso);
              return (
                <Pressable
                  key={cell.iso}
                  style={[
                    styles.monthCell,
                    !cell.inMonth && styles.monthCellOther,
                    cell.iso === selectedDate && styles.monthCellSelected,
                  ]}
                  onPress={() => {
                    onSelectDate(cell.iso);
                    onSwitchMode('day');
                  }}
                >
                  <Text
                    style={[
                      styles.monthDayNum,
                      cell.iso === todayISO && { color: COLORS.triage, fontWeight: '700' },
                    ]}
                  >
                    {cell.dayNum}
                  </Text>
                  <View style={styles.dotRow}>
                    {cellEvents.slice(0, 3).map((ev) => (
                      <View
                        key={ev.id}
                        style={[
                          styles.monthDot,
                          ev.category === 'sports' && { backgroundColor: COLORS.sage },
                          ev.category === 'school' && { backgroundColor: COLORS.slate },
                        ]}
                      />
                    ))}
                  </View>
                  {cellEvents.slice(0, 2).map((ev) => (
                    <Text key={ev.id} numberOfLines={1} style={styles.monthEventSnippet}>
                      {ev.title}
                    </Text>
                  ))}
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {/* Add Plan Modal */}
      <Modal visible={showEventModal} transparent animationType="fade" onRequestClose={() => setShowEventModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <ScrollView>
              <View style={styles.modalHeader}>
                <Text style={styles.cardTitle}>{editingEventId ? 'Edit Plan' : 'Add a Plan'}</Text>
                <Pressable onPress={() => setShowEventModal(false)}>
                  <Ionicons name="close" size={20} color={COLORS.inkSecondary} />
                </Pressable>
              </View>
              <Text style={styles.fieldLabel}>What is it?</Text>
              <TextInput
                style={styles.input}
                value={evTitle}
                onChangeText={setEvTitle}
                placeholder="e.g., Piano Lesson, Soccer Practice"
                maxLength={140}
              />
              <Text style={styles.fieldLabel}>Date</Text>
              <DateTimeInput mode="date" value={evDate} onChange={setEvDate} showDateShortcuts />
              <View style={styles.twoCol}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.fieldLabel}>Starts</Text>
                  <DateTimeInput mode="time" value={evStart} onChange={handleStartTimeChange} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.fieldLabel}>Ends</Text>
                  <DateTimeInput mode="time" value={evEnd} onChange={setEvEnd} />
                </View>
              </View>
              <Text style={styles.fieldLabel}>Where</Text>
              <TextInput
                style={styles.input}
                value={evLocation}
                onChangeText={setEvLocation}
                placeholder="Field 4, Elementary Gym..."
                maxLength={200}
              />

              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
                <Text style={[styles.fieldLabel, { marginTop: 0 }]}>Plan Owner (who's leading this?)</Text>
                {onOpenContacts && (
                  <Pressable
                    onPress={() => onOpenContacts()}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 }}
                  >
                    <Ionicons name="people-outline" size={13} color={COLORS.primary} />
                    <Text style={{ fontSize: 12, fontWeight: '600', color: COLORS.primary }}>
                      Manage Contacts
                    </Text>
                  </Pressable>
                )}
              </View>
              {suggestedPeople.length > 0 && (
                <View style={[styles.pillPicker, { marginBottom: 6 }]}>
                  {suggestedPeople.map((person) => {
                    const active = evPlanOwner.trim().toLowerCase() === person.name.toLowerCase();
                    return (
                      <Pressable
                        key={`owner-${person.name}`}
                        style={[styles.pickerPill, active && styles.pickerPillActive]}
                        onPress={() => setEvPlanOwner(active ? '' : person.name)}
                      >
                        <Text style={[styles.pickerPillText, active && styles.pickerPillTextActive]}>
                          {formatPersonPillLabel(person)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
              <TextInput
                style={styles.input}
                value={evPlanOwner}
                onChangeText={setEvPlanOwner}
                placeholder="e.g., Jamie, Alex, Grandma..."
                maxLength={60}
              />
              {onQuickSaveContact &&
                evPlanOwner.trim().length > 0 &&
                !isSavedContactName(evPlanOwner, contacts) && (
                  <Pressable
                    style={styles.quickSaveContactBtn}
                    onPress={() => void onQuickSaveContact(evPlanOwner.trim())}
                  >
                    <Ionicons name="person-add-outline" size={13} color={COLORS.primary} />
                    <Text style={styles.quickSaveContactText}>
                      Save "{evPlanOwner.trim()}" to Contacts
                    </Text>
                  </Pressable>
                )}

              <Text style={styles.fieldLabel}>Participants (who's going?)</Text>
              {suggestedPeople.length > 0 && (
                <View style={[styles.pillPicker, { marginBottom: 6 }]}>
                  {suggestedPeople.map((person) => {
                    const active = evParticipants.some((p) => p.toLowerCase() === person.name.toLowerCase());
                    return (
                      <Pressable
                        key={`part-${person.name}`}
                        style={[styles.pickerPill, active && styles.pickerPillActive]}
                        onPress={() => toggleParticipantInList(person.name, evParticipants, setEvParticipants)}
                      >
                        <Text style={[styles.pickerPillText, active && styles.pickerPillTextActive]}>
                          {active ? `✓ ${person.name}` : `+ ${formatPersonPillLabel(person)}`}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
              {evParticipants.length > 0 && (
                <View style={[styles.pillPicker, { marginBottom: 6 }]}>
                  {evParticipants.map((person) => (
                    <Pressable
                      key={`sel-${person}`}
                      style={[styles.chip, { backgroundColor: COLORS.slateBg, borderColor: COLORS.slateBorder }]}
                      onPress={() =>
                        setEvParticipants((prev) => prev.filter((p) => p.toLowerCase() !== person.toLowerCase()))
                      }
                    >
                      <Text style={[styles.chipLabel, { color: COLORS.slate }]}>{person}</Text>
                      <Ionicons name="close" size={12} color={COLORS.slate} />
                    </Pressable>
                  ))}
                </View>
              )}
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={evParticipantDraft}
                  onChangeText={setEvParticipantDraft}
                  placeholder="Add name(s), e.g., Maya, Leo"
                  maxLength={120}
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    addParticipantToList(evParticipantDraft, evParticipants, setEvParticipants);
                    setEvParticipantDraft('');
                  }}
                />
                <Pressable
                  style={[styles.secondaryBtn, !evParticipantDraft.trim() && { opacity: 0.5 }]}
                  disabled={!evParticipantDraft.trim()}
                  onPress={() => {
                    addParticipantToList(evParticipantDraft, evParticipants, setEvParticipants);
                    setEvParticipantDraft('');
                  }}
                >
                  <Ionicons name="add" size={14} color={COLORS.inkPrimary} />
                  <Text style={styles.secondaryBtnText}>Add</Text>
                </Pressable>
              </View>
              {onQuickSaveContact &&
                evParticipantDraft.trim().length > 0 &&
                !evParticipantDraft.includes(',') &&
                !isSavedContactName(evParticipantDraft, contacts) && (
                  <Pressable
                    style={styles.quickSaveContactBtn}
                    onPress={() => {
                      const trimmed = evParticipantDraft.trim();
                      addParticipantToList(trimmed, evParticipants, setEvParticipants);
                      setEvParticipantDraft('');
                      void onQuickSaveContact(trimmed);
                    }}
                  >
                    <Ionicons name="person-add-outline" size={13} color={COLORS.primary} />
                    <Text style={styles.quickSaveContactText}>
                      Add &amp; save "{evParticipantDraft.trim()}" to Contacts
                    </Text>
                  </Pressable>
                )}

              <Pressable
                style={styles.moreOptionsToggle}
                onPress={() => setShowMoreEventFields((v) => !v)}
              >
                <Text style={styles.moreOptionsText}>
                  {showMoreEventFields ? 'Hide extra options' : 'More options (Category, Privacy, Notes)'}
                </Text>
                <Ionicons
                  name={showMoreEventFields ? 'chevron-up' : 'chevron-down'}
                  size={15}
                  color={COLORS.primary}
                />
              </Pressable>

              {showMoreEventFields && (
                <>
                  <Text style={styles.fieldLabel}>Category</Text>
                  <View style={styles.pillPicker}>
                    {CATEGORIES.map((c) => (
                      <Pressable
                        key={c}
                        style={[styles.pickerPill, evCategory === c && styles.pickerPillActive]}
                        onPress={() => setEvCategory(c)}
                      >
                        <Text style={[styles.pickerPillText, evCategory === c && styles.pickerPillTextActive]}>
                          {c}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.fieldLabel}>Who can see details?</Text>
                  <View style={styles.pillPicker}>
                    {(['family_shared', 'private_busy'] as Visibility[]).map((v) => (
                      <Pressable
                        key={v}
                        style={[styles.pickerPill, evVisibility === v && styles.pickerPillActive]}
                        onPress={() => setEvVisibility(v)}
                      >
                        <Text style={[styles.pickerPillText, evVisibility === v && styles.pickerPillTextActive]}>
                          {v === 'family_shared' ? 'Everyone in Family' : 'Busy (details hidden)'}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.fieldLabel}>Notes</Text>
                  <TextInput
                    style={[styles.input, { minHeight: 60 }]}
                    value={evNotes}
                    onChangeText={setEvNotes}
                    multiline
                    maxLength={600}
                  />
                </>
              )}

              <View style={styles.modalFooter}>
                <Pressable style={styles.secondaryBtn} onPress={() => setShowEventModal(false)}>
                  <Text style={styles.secondaryBtnText}>Cancel</Text>
                </Pressable>
                <Pressable style={styles.primaryBtn} onPress={submitEvent}>
                  <Text style={styles.primaryBtnText}>{editingEventId ? 'Save Changes' : 'Save Plan'}</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Add Reminder Modal */}
      <Modal visible={showTaskModal} transparent animationType="fade" onRequestClose={() => setShowTaskModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.cardTitle}>Add to Don't Forget</Text>
              <Pressable onPress={() => setShowTaskModal(false)}>
                <Ionicons name="close" size={20} color={COLORS.inkSecondary} />
              </Pressable>
            </View>
            <Text style={styles.fieldLabel}>What do we need to remember?</Text>
            <TextInput
              style={styles.input}
              value={tTitle}
              onChangeText={setTTitle}
              placeholder="Pack jersey & water bottle"
              maxLength={160}
            />
            <Text style={styles.fieldLabel}>Date</Text>
            <DateTimeInput mode="date" value={tDueDate} onChange={setTDueDate} showDateShortcuts />
            <Text style={styles.fieldLabel}>Time</Text>
            <DateTimeInput mode="time" value={tDueTime} onChange={setTDueTime} />
            {dayEvents.length > 0 && (
              <>
                <Text style={styles.fieldLabel}>Tie to a plan (optional)</Text>
                <View style={styles.pillPicker}>
                  <Pressable
                    style={[styles.pickerPill, !tEventId && styles.pickerPillActive]}
                    onPress={() => setTEventId('')}
                  >
                    <Text style={[styles.pickerPillText, !tEventId && styles.pickerPillTextActive]}>
                      General
                    </Text>
                  </Pressable>
                  {dayEvents.map((ev) => (
                    <Pressable
                      key={ev.id}
                      style={[styles.pickerPill, tEventId === ev.id && styles.pickerPillActive]}
                      onPress={() => setTEventId(ev.id)}
                    >
                      <Text style={[styles.pickerPillText, tEventId === ev.id && styles.pickerPillTextActive]}>
                        {ev.title}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {tEventId ? (
                  <>
                    <Text style={styles.fieldLabel}>Minutes Before</Text>
                    <TextInput
                      style={styles.input}
                      value={tOffset}
                      onChangeText={setTOffset}
                      keyboardType="numeric"
                    />
                  </>
                ) : null}
              </>
            )}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
              <Text style={[styles.fieldLabel, { marginTop: 0 }]}>Who's handling this? (optional)</Text>
              {onOpenContacts && (
                <Pressable
                  onPress={() => onOpenContacts()}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 }}
                >
                  <Ionicons name="people-outline" size={13} color={COLORS.primary} />
                  <Text style={{ fontSize: 12, fontWeight: '600', color: COLORS.primary }}>
                    Contacts
                  </Text>
                </Pressable>
              )}
            </View>
            {suggestedPeople.length > 0 && (
              <View style={[styles.pillPicker, { marginBottom: 6 }]}>
                {suggestedPeople.map((person) => {
                  const active = tAssignee.trim().toLowerCase() === person.name.toLowerCase();
                  return (
                    <Pressable
                      key={`task-assignee-${person.name}`}
                      style={[styles.pickerPill, active && styles.pickerPillActive]}
                      onPress={() => setTAssignee(active ? '' : person.name)}
                    >
                      <Text style={[styles.pickerPillText, active && styles.pickerPillTextActive]}>
                        {formatPersonPillLabel(person)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            <TextInput style={styles.input} value={tAssignee} onChangeText={setTAssignee} placeholder="Jamie, Alex, Grandma..." maxLength={60} />
            {onQuickSaveContact &&
              tAssignee.trim().length > 0 &&
              !isSavedContactName(tAssignee, contacts) && (
                <Pressable
                  style={styles.quickSaveContactBtn}
                  onPress={() => void onQuickSaveContact(tAssignee.trim())}
                >
                  <Ionicons name="person-add-outline" size={13} color={COLORS.primary} />
                  <Text style={styles.quickSaveContactText}>
                    Save "{tAssignee.trim()}" to Contacts
                  </Text>
                </Pressable>
              )}
            <View style={styles.modalFooter}>
              <Pressable style={styles.secondaryBtn} onPress={() => setShowTaskModal(false)}>
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.primaryBtn} onPress={submitTask}>
                <Text style={styles.primaryBtnText}>Save Reminder</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Who's On It Modal */}
      <Modal visible={Boolean(chipModalEvent)} transparent animationType="fade" onRequestClose={() => setChipModalEvent(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.cardTitle}>Who's On It?</Text>
              <Pressable onPress={() => setChipModalEvent(null)}>
                <Ionicons name="close" size={20} color={COLORS.inkSecondary} />
              </Pressable>
            </View>
            <Text style={styles.cardSubtitle}>For {chipModalEvent?.title}</Text>

            <Text style={[styles.fieldLabel, { marginTop: 10 }]}>1-tap quick spots</Text>
            <View style={styles.pillPicker}>
              {(
                [
                  { type: 'driver', label: 'Driver' },
                  { type: 'pickup', label: 'Pickup' },
                  { type: 'snack', label: 'Snacks' },
                  { type: 'bring', label: 'Bring Gear' },
                ] as { type: ChipType; label: string }[]
              ).map((preset) => (
                <Pressable
                  key={preset.label}
                  style={styles.quickRolePreset}
                  onPress={async () => {
                    if (!chipModalEvent) return;
                    const ev = chipModalEvent;
                    setChipModalEvent(null);
                    await onAddChip(ev, {
                      type: preset.type,
                      label: preset.label,
                      assignee: '',
                      claimed: false,
                    });
                  }}
                >
                  <Ionicons name="add" size={13} color={COLORS.primary} />
                  <Text style={styles.quickRolePresetText}>{preset.label}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.fieldLabel, { marginTop: 10 }]}>Or customize</Text>
            <View style={styles.pillPicker}>
              {CHIP_TYPES.map((ct) => (
                <Pressable
                  key={ct}
                  style={[styles.pickerPill, chipType === ct && styles.pickerPillActive]}
                  onPress={() => setChipType(ct)}
                >
                  <Text style={[styles.pickerPillText, chipType === ct && styles.pickerPillTextActive]}>
                    {ct}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.fieldLabel}>What's needed?</Text>
            <TextInput
              style={styles.input}
              value={chipLabel}
              onChangeText={setChipLabel}
              placeholder="e.g., Pickup after practice, Orange slices"
              maxLength={60}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
              <Text style={[styles.fieldLabel, { marginTop: 0 }]}>Who's on it? (leave blank if still open)</Text>
              {onOpenContacts && (
                <Pressable
                  onPress={() => onOpenContacts()}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 }}
                >
                  <Ionicons name="people-outline" size={13} color={COLORS.primary} />
                  <Text style={{ fontSize: 12, fontWeight: '600', color: COLORS.primary }}>
                    Contacts
                  </Text>
                </Pressable>
              )}
            </View>
            {suggestedPeople.length > 0 && (
              <View style={[styles.pillPicker, { marginBottom: 6 }]}>
                {suggestedPeople.map((person) => {
                  const active = chipAssignee.trim().toLowerCase() === person.name.toLowerCase();
                  return (
                    <Pressable
                      key={`chip-assignee-${person.name}`}
                      style={[styles.pickerPill, active && styles.pickerPillActive]}
                      onPress={() => setChipAssignee(active ? '' : person.name)}
                    >
                      <Text style={[styles.pickerPillText, active && styles.pickerPillTextActive]}>
                        {formatPersonPillLabel(person)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            <TextInput style={styles.input} value={chipAssignee} onChangeText={setChipAssignee} placeholder="e.g., Jamie, Grandma Linda" maxLength={60} />
            {onQuickSaveContact &&
              chipAssignee.trim().length > 0 &&
              !isSavedContactName(chipAssignee, contacts) && (
                <Pressable
                  style={styles.quickSaveContactBtn}
                  onPress={() => void onQuickSaveContact(chipAssignee.trim())}
                >
                  <Ionicons name="person-add-outline" size={13} color={COLORS.primary} />
                  <Text style={styles.quickSaveContactText}>
                    Save "{chipAssignee.trim()}" to Contacts
                  </Text>
                </Pressable>
              )}
            <View style={styles.modalFooter}>
              <Pressable style={styles.secondaryBtn} onPress={() => setChipModalEvent(null)}>
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.primaryBtn} onPress={submitChip}>
                <Text style={styles.primaryBtnText}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Plan Owner & Participants Modal */}
      <Modal
        visible={Boolean(peopleModalEvent)}
        transparent
        animationType="fade"
        onRequestClose={() => setPeopleModalEvent(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <ScrollView>
              <View style={styles.modalHeader}>
                <Text style={styles.cardTitle}>Owner &amp; Participants</Text>
                <Pressable onPress={() => setPeopleModalEvent(null)}>
                  <Ionicons name="close" size={20} color={COLORS.inkSecondary} />
                </Pressable>
              </View>
              <Text style={styles.cardSubtitle}>For {peopleModalEvent?.title}</Text>

              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
                <Text style={[styles.fieldLabel, { marginTop: 0 }]}>Plan Owner (who's leading this?)</Text>
                {onOpenContacts && (
                  <Pressable
                    onPress={() => onOpenContacts()}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 }}
                  >
                    <Ionicons name="people-outline" size={13} color={COLORS.primary} />
                    <Text style={{ fontSize: 12, fontWeight: '600', color: COLORS.primary }}>
                      Manage Contacts
                    </Text>
                  </Pressable>
                )}
              </View>
              {suggestedPeople.length > 0 && (
                <View style={[styles.pillPicker, { marginBottom: 6 }]}>
                  {suggestedPeople.map((person) => {
                    const active = pmOwner.trim().toLowerCase() === person.name.toLowerCase();
                    return (
                      <Pressable
                        key={`pm-owner-${person.name}`}
                        style={[styles.pickerPill, active && styles.pickerPillActive]}
                        onPress={() => setPmOwner(active ? '' : person.name)}
                      >
                        <Text style={[styles.pickerPillText, active && styles.pickerPillTextActive]}>
                          {formatPersonPillLabel(person)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
              <TextInput
                style={styles.input}
                value={pmOwner}
                onChangeText={setPmOwner}
                placeholder="e.g., Jamie, Alex, Grandma..."
                maxLength={60}
              />
              {onQuickSaveContact &&
                pmOwner.trim().length > 0 &&
                !isSavedContactName(pmOwner, contacts) && (
                  <Pressable
                    style={styles.quickSaveContactBtn}
                    onPress={() => void onQuickSaveContact(pmOwner.trim())}
                  >
                    <Ionicons name="person-add-outline" size={13} color={COLORS.primary} />
                    <Text style={styles.quickSaveContactText}>
                      Save "{pmOwner.trim()}" to Contacts
                    </Text>
                  </Pressable>
                )}

              <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Participants (who's going?)</Text>
              {suggestedPeople.length > 0 && (
                <View style={[styles.pillPicker, { marginBottom: 6 }]}>
                  {suggestedPeople.map((person) => {
                    const active = pmParticipants.some((p) => p.toLowerCase() === person.name.toLowerCase());
                    return (
                      <Pressable
                        key={`pm-part-${person.name}`}
                        style={[styles.pickerPill, active && styles.pickerPillActive]}
                        onPress={() => toggleParticipantInList(person.name, pmParticipants, setPmParticipants)}
                      >
                        <Text style={[styles.pickerPillText, active && styles.pickerPillTextActive]}>
                          {active ? `✓ ${person.name}` : `+ ${formatPersonPillLabel(person)}`}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
              {pmParticipants.length > 0 && (
                <View style={[styles.pillPicker, { marginBottom: 6 }]}>
                  {pmParticipants.map((person) => (
                    <Pressable
                      key={`pm-sel-${person}`}
                      style={[styles.chip, { backgroundColor: COLORS.slateBg, borderColor: COLORS.slateBorder }]}
                      onPress={() =>
                        setPmParticipants((prev) => prev.filter((p) => p.toLowerCase() !== person.toLowerCase()))
                      }
                    >
                      <Text style={[styles.chipLabel, { color: COLORS.slate }]}>{person}</Text>
                      <Ionicons name="close" size={12} color={COLORS.slate} />
                    </Pressable>
                  ))}
                </View>
              )}
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={pmDraft}
                  onChangeText={setPmDraft}
                  placeholder="Add name(s), e.g., Maya, Leo"
                  maxLength={120}
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    addParticipantToList(pmDraft, pmParticipants, setPmParticipants);
                    setPmDraft('');
                  }}
                />
                <Pressable
                  style={[styles.secondaryBtn, !pmDraft.trim() && { opacity: 0.5 }]}
                  disabled={!pmDraft.trim()}
                  onPress={() => {
                    addParticipantToList(pmDraft, pmParticipants, setPmParticipants);
                    setPmDraft('');
                  }}
                >
                  <Ionicons name="add" size={14} color={COLORS.inkPrimary} />
                  <Text style={styles.secondaryBtnText}>Add</Text>
                </Pressable>
              </View>
              {onQuickSaveContact &&
                pmDraft.trim().length > 0 &&
                !pmDraft.includes(',') &&
                !isSavedContactName(pmDraft, contacts) && (
                  <Pressable
                    style={styles.quickSaveContactBtn}
                    onPress={() => {
                      const trimmed = pmDraft.trim();
                      addParticipantToList(trimmed, pmParticipants, setPmParticipants);
                      setPmDraft('');
                      void onQuickSaveContact(trimmed);
                    }}
                  >
                    <Ionicons name="person-add-outline" size={13} color={COLORS.primary} />
                    <Text style={styles.quickSaveContactText}>
                      Add &amp; save "{pmDraft.trim()}" to Contacts
                    </Text>
                  </Pressable>
                )}

              <View style={styles.modalFooter}>
                <Pressable style={styles.secondaryBtn} onPress={() => setPeopleModalEvent(null)}>
                  <Text style={styles.secondaryBtnText}>Cancel</Text>
                </Pressable>
                <Pressable style={styles.primaryBtn} onPress={submitPeopleModal}>
                  <Text style={styles.primaryBtnText}>Save</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
      {Platform.OS === 'web' && (
        <input
          ref={scanInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file && onScanPhoto) {
              try {
                const ready = await preparePhotoForUpload(file);
                await onScanPhoto({
                  imageBase64: ready.base64,
                  mimeType: ready.mimeType,
                  fileName: ready.fileName,
                  sourceType: 'flyer',
                });
              } catch {
                onToast('Could not read that photo. Please try again.');
              }
            }
            e.target.value = '';
          }}
        />
      )}

      <Modal visible={showAddSheet} transparent animationType="fade" onRequestClose={() => setShowAddSheet(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setShowAddSheet(false)}>
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={styles.modalTitle}>Add to Your Week</Text>
              <Pressable onPress={() => setShowAddSheet(false)} style={{ padding: 4 }}>
                <Ionicons name="close" size={20} color={COLORS.inkSecondary} />
              </Pressable>
            </View>
            <View style={{ gap: 8 }}>
              <Pressable
                style={styles.addOptionRow}
                onPress={() => {
                  setShowAddSheet(false);
                  openNewEvent();
                }}
              >
                <View style={[styles.addOptionIcon, { backgroundColor: COLORS.surfaceLow }]}>
                  <Ionicons name="calendar-outline" size={18} color={COLORS.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.addOptionTitle}>Add a Single Plan</Text>
                  <Text style={styles.addOptionSub}>One-off appointment, dinner, or errand</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={COLORS.inkMuted} />
              </Pressable>

              <Pressable
                style={styles.addOptionRow}
                onPress={() => {
                  setShowAddSheet(false);
                  setShowMagicBar(true);
                }}
              >
                <View style={[styles.addOptionIcon, { backgroundColor: COLORS.triageBg }]}>
                  <Ionicons name="sparkles-outline" size={18} color={COLORS.triage} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.addOptionTitle}>Quick Add (Magic Bar)</Text>
                  <Text style={styles.addOptionSub}>Type or paste a text — lands in Triage for 1-tap Approve</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={COLORS.inkMuted} />
              </Pressable>

              {Platform.OS === 'web' && onScanPhoto && (
                <Pressable
                  style={styles.addOptionRow}
                  onPress={() => {
                    setShowAddSheet(false);
                    scanInputRef.current?.click();
                  }}
                >
                  <View style={[styles.addOptionIcon, { backgroundColor: COLORS.sageBg }]}>
                    <Ionicons name="camera-outline" size={18} color={COLORS.sage} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.addOptionTitle}>Scan Paper or Flyer</Text>
                    <Text style={styles.addOptionSub}>Wall calendar, school sheet, or lunch order → Inbox</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={COLORS.inkMuted} />
                </Pressable>
              )}

              {onOpenContacts && (
                <Pressable
                  style={styles.addOptionRow}
                  onPress={() => {
                    setShowAddSheet(false);
                    onOpenContacts();
                  }}
                >
                  <View style={[styles.addOptionIcon, { backgroundColor: COLORS.slateBg }]}>
                    <Ionicons name="people-outline" size={18} color={COLORS.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.addOptionTitle}>Household Contacts</Text>
                    <Text style={styles.addOptionSub}>
                      Manage family, sitters, coaches &amp; carpool parents ({contacts.length})
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={COLORS.inkMuted} />
                </Pressable>
              )}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* One-Thumb Magic Bar (+ Add) Modal: Single input -> Triage Firewall (pending) */}
      <Modal
        visible={showMagicBar}
        transparent
        animationType="slide"
        onRequestClose={() => setShowMagicBar(false)}
      >
        <Pressable style={styles.magicBackdrop} onPress={() => setShowMagicBar(false)}>
          <Pressable style={styles.magicSheet} onPress={() => {}}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View>
                <Text style={styles.modalTitle}>Magic Bar</Text>
                <Text style={{ fontSize: 12, color: COLORS.inkSecondary }}>
                  Lands in Triage for 1-tap Approve — never auto-changes your calendar.
                </Text>
              </View>
              <Pressable
                onPress={() => setShowMagicBar(false)}
                style={styles.magicCloseBtn}
                accessibilityLabel="Close Magic Bar"
              >
                <Ionicons name="close" size={20} color={COLORS.inkSecondary} />
              </Pressable>
            </View>
            <TextInput
              style={styles.magicInput}
              value={magicBarText}
              onChangeText={setMagicBarText}
              placeholder='e.g. "Ellie soccer Tue 5:30pm at Oak Ridge Field 2"'
              multiline
              maxLength={800}
              autoFocus
            />
            <Pressable
              style={[
                styles.magicSubmitBtn,
                (!magicBarText.trim() || magicBarBusy) && { opacity: 0.55 },
              ]}
              onPress={handleSubmitMagicBar}
              disabled={!magicBarText.trim() || magicBarBusy}
            >
              <Ionicons name="sparkles" size={16} color="#FFFFFF" />
              <Text style={styles.magicSubmitText}>
                {magicBarBusy ? 'Sending to Triage...' : 'Send to Triage'}
              </Text>
            </Pressable>
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16 }}>
              <Pressable
                style={styles.magicSecondaryLink}
                onPress={() => {
                  setShowMagicBar(false);
                  openNewEvent();
                }}
              >
                <Text style={styles.magicSecondaryLinkText}>Manual form</Text>
              </Pressable>
              {Platform.OS === 'web' && onScanPhoto && (
                <Pressable
                  style={styles.magicSecondaryLink}
                  onPress={() => {
                    setShowMagicBar(false);
                    scanInputRef.current?.click();
                  }}
                >
                  <Text style={styles.magicSecondaryLinkText}>Scan photo</Text>
                </Pressable>
              )}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Quick Assign Bottom Sheet (tapping any owner/status pill) */}
      <QuickAssignSheet
        event={quickAssignEvent}
        allEvents={events}
        currentUserName={currentUserName}
        onClose={() => setQuickAssignEventId(null)}
        onClaimEvent={handleClaimEvent}
        onReleaseEvent={handleReleaseEvent}
        onToggleChip={onToggleChip}
        onSplitInOut={handleSplitInOut}
        onShareRideLink={handleShareRideLink}
        onOpenFullEdit={openEditEvent}
      />

      {/* Sticky Bottom Bar: Deterministic Quick Chips (zero AI) + Magic Bar (+ Add) */}
      {isMobileOneThumb && (mode === 'day' || mode === 'week') && (
        <View style={styles.oneThumbStickyBar} nativeID="one-thumb-sticky-bar">
          <View style={styles.oneThumbQuickChips}>
            <Pressable
              style={[styles.quickChipBtn, { backgroundColor: COLORS.amberBg }]}
              onPress={() => void handleQuickNeedRide()}
              accessibilityRole="button"
            >
              <Text style={[styles.quickChipText, { color: COLORS.amberInk }]}>Need Ride</Text>
            </Pressable>
            <Pressable
              style={[styles.quickChipBtn, { backgroundColor: COLORS.sageContainer }]}
              onPress={() => void handleQuickICanDrive()}
              accessibilityRole="button"
            >
              <Text style={[styles.quickChipText, { color: COLORS.onSageContainer }]}>I Can Drive</Text>
            </Pressable>
          </View>
          <Pressable
            style={styles.magicAddBtn}
            onPress={() => setShowMagicBar(true)}
            accessibilityRole="button"
            accessibilityLabel="Add plan with Magic Bar"
          >
            <Ionicons name="add" size={20} color="#FFFFFF" />
            <Text style={styles.magicAddBtnText}>Add</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: 16, width: '100%', maxWidth: '100%' },
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, width: '100%' },
  pageTitle: { fontSize: 24, fontWeight: '700', color: COLORS.inkPrimary, letterSpacing: -0.5 },
  pageSubtitle: { fontSize: 13, color: COLORS.inkSecondary, marginTop: 2 },
  modeSwitcher: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 9999,
    padding: 3,
    gap: 2,
  },
  modePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 9999,
  },
  modePillActive: {
    backgroundColor: COLORS.surface,
  },
  modePillText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
  modePillTextActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, maxWidth: '100%' },
  dateNav: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 34,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 10,
    paddingHorizontal: 3,
  },
  iconBtn: { padding: 6, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  todayBtn: { paddingHorizontal: 10, height: 28, justifyContent: 'center' },
  todayBtnText: { fontSize: 13, fontWeight: '600', color: COLORS.inkPrimary },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 34,
    backgroundColor: COLORS.inkPrimary,
    paddingHorizontal: 13,
    borderRadius: 8,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 34,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 11,
    borderRadius: 8,
  },
  secondaryBtnText: { color: COLORS.inkPrimary, fontSize: 13, fontWeight: '600' },
  dayLayout: { flexDirection: 'column', gap: 16 },
  dayLayoutWide: { flexDirection: 'row', alignItems: 'flex-start' },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 16,
    padding: 16,
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: COLORS.inkPrimary },
  emptyBody: { fontSize: 13, color: COLORS.inkSecondary, textAlign: 'center', marginBottom: 6 },
  eventCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 14,
    padding: 15,
  },
  eventTopRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
  timePill: { backgroundColor: COLORS.subtle, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  timePillText: { fontSize: 12, fontWeight: '600', color: COLORS.inkSecondary },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, maxWidth: '100%' },
  catBadge: { backgroundColor: COLORS.subtle, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  privateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F5F5F4',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  catBadgeText: { fontSize: 11, fontWeight: '600', color: COLORS.inkSecondary, textTransform: 'capitalize' },
  eventTitle: { fontSize: 17, fontWeight: '700', color: COLORS.inkPrimary, marginTop: 8 },
  eventMeta: { fontSize: 13, color: COLORS.inkSecondary, marginTop: 4 },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.subtle,
    maxWidth: '100%',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '100%',
    flexShrink: 1,
    backgroundColor: COLORS.amberBg,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  chipClaimed: { backgroundColor: COLORS.sageBg, borderColor: COLORS.sageBorder },
  chipType: { fontSize: 10, fontWeight: '700', color: '#92400E', flexShrink: 0 },
  chipLabel: { fontSize: 12, fontWeight: '500', color: '#92400E', flexShrink: 1 },
  chipTextClaimed: { color: '#166534' },
  addChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  addChipText: { fontSize: 12, color: COLORS.inkMuted, fontWeight: '500' },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: COLORS.inkPrimary },
  cardSubtitle: { fontSize: 12, color: COLORS.inkMuted, marginTop: 2 },
  mutedText: { fontSize: 13, color: COLORS.inkMuted },
  mutedSmall: { fontSize: 11, color: COLORS.inkMuted },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.subtle,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkboxDone: { backgroundColor: COLORS.sage, borderColor: COLORS.sage },
  taskTitle: { fontSize: 14, fontWeight: '500', color: COLORS.inkPrimary },
  taskDone: { textDecorationLine: 'line-through', color: COLORS.inkMuted },
  taskMetaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 4, maxWidth: '100%' },
  offsetPill: { backgroundColor: COLORS.slateBg, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, maxWidth: '100%', flexShrink: 1 },
  offsetPillText: { fontSize: 11, fontWeight: '600', color: COLORS.slate, flexShrink: 1 },
  weekGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  weekCol: {
    flexGrow: 1,
    flexBasis: 145,
    minHeight: 200,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  weekColToday: { borderColor: COLORS.inkPrimary, borderWidth: 1.5 },
  weekColHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.subtle,
  },
  weekDayLabel: { fontSize: 13, fontWeight: '700', color: COLORS.inkPrimary },
  weekDateLabel: { fontSize: 12, color: COLORS.inkMuted },
  weekMiniCard: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 8,
    padding: 8,
  },
  weekMiniTime: { fontSize: 11, color: COLORS.inkMuted },
  weekMiniTitle: { fontSize: 13, fontWeight: '600', color: COLORS.inkPrimary, marginTop: 2 },
  openChipHint: { fontSize: 11, fontWeight: '600', color: COLORS.amber, marginTop: 3 },
  monthDowRow: { flexDirection: 'row', marginBottom: 6 },
  monthDowText: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', color: COLORS.inkMuted },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  monthCell: {
    width: '14.28%',
    minHeight: 74,
    padding: 5,
    borderWidth: 0.5,
    borderColor: COLORS.borderSubtle,
    backgroundColor: COLORS.surface,
    gap: 3,
  },
  monthCellOther: { opacity: 0.45, backgroundColor: COLORS.subtle },
  monthCellSelected: { borderColor: COLORS.inkPrimary, borderWidth: 1.5 },
  monthDayNum: { fontSize: 12, fontWeight: '600', color: COLORS.inkPrimary },
  dotRow: { flexDirection: 'row', gap: 3 },
  monthDot: { width: 6, height: 6, borderRadius: 999, backgroundColor: COLORS.triage },
  monthEventSnippet: { fontSize: 10, color: COLORS.inkSecondary },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(28,25,23,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '90%',
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 20,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: COLORS.inkSecondary, marginBottom: 4, marginTop: 8 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 14,
    color: COLORS.inkPrimary,
    backgroundColor: COLORS.surface,
  },
  twoCol: { flexDirection: 'row', gap: 10 },
  pillPicker: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  pickerPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  pickerPillActive: { backgroundColor: COLORS.inkPrimary, borderColor: COLORS.inkPrimary },
  pickerPillText: { fontSize: 12, fontWeight: '600', color: COLORS.inkSecondary, textTransform: 'capitalize' },
  pickerPillTextActive: { color: '#FFFFFF' },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 16 },
  modalTitle: { fontSize: 18, fontWeight: '700', color: COLORS.inkPrimary },
  addOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 12,
    padding: 12,
  },
  addOptionIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addOptionTitle: { fontSize: 14, fontWeight: '700', color: COLORS.inkPrimary },
  addOptionSub: { fontSize: 12, color: COLORS.inkSecondary, marginTop: 1 },
  overflowMenuBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.triageBg,
    borderWidth: 1,
    borderColor: COLORS.triageBorder,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  quickTaskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSubtle,
  },
  quickTaskInput: {
    flex: 1,
    height: 38,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.canvas,
    borderRadius: 10,
    paddingHorizontal: 11,
    fontSize: 13,
    color: COLORS.inkPrimary,
  },
  quickTaskBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreOptionsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  moreOptionsText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.primary,
  },
  quickRolePreset: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.surfaceLow,
  },
  quickRolePresetText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  emptyActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  eventActionBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSubtle,
  },
  eventActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  eventActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  quickSaveContactBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: COLORS.slateBg,
    borderWidth: 1,
    borderColor: COLORS.slateBorder,
  },
  quickSaveContactText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  // One-Thumb Mobile Card (3 elements matching OneThumbWeekMobile.html)
  readinessPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: COLORS.amberBg,
  },
  readinessDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  readinessPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.amberInk,
  },
  triageJumpPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: COLORS.subtle,
  },
  triageJumpText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  oneThumbDayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  oneThumbDayHeading: {
    fontFamily: FONTS.display,
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.inkPrimary,
    letterSpacing: -0.3,
  },
  todayChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  todayChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  oneThumbCard: {
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  oneThumbCardLeft: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  oneThumbTime: {
    fontFamily: FONTS.mono,
    fontSize: 12,
    color: COLORS.inkSecondary,
  },
  oneThumbTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  oneThumbCardRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  participantDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  participantDotText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  ownerStatusPill: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerStatusPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  // Sticky One-Thumb Bottom Bar (Need Ride, I Can Drive, + Add)
  oneThumbStickyBar: {
    marginTop: 12,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  oneThumbQuickChips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  quickChipBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickChipText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  magicAddBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    flexShrink: 0,
  },
  magicAddBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  magicBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11, 28, 48, 0.35)',
    justifyContent: 'flex-end',
  },
  magicSheet: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 2,
    borderTopColor: COLORS.borderSubtle,
    padding: 16,
    gap: 12,
  },
  magicCloseBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.surfaceLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  magicInput: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.canvas,
    borderRadius: 12,
    padding: 12,
    minHeight: 84,
    fontSize: 15,
    color: COLORS.inkPrimary,
    textAlignVertical: 'top',
  },
  magicSubmitBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  magicSubmitText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  magicSecondaryLink: {
    minHeight: 44,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  magicSecondaryLinkText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
});
