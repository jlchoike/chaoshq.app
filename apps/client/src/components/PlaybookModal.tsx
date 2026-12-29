import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { User } from 'firebase/auth';
import { COLORS, FONTS, RADII } from '../theme';
import { BrandAccentBar } from './BrandLogo';
import {
  generatePlaybookPlan,
  getFeaturedPlaybooks,
  getMorePlaybookIdeas,
  getPlaybookById,
  type GeneratedPlaybookPlan,
  type PlaybookId,
  type PlaybookPermission,
  type PlaybookTemplate,
} from '../services/playbooks';
import { openMailComposer, openSmsComposer, shareOrCopyText } from '../utils/pwa';

interface PlaybookMember {
  uid: string;
  name: string;
  email: string;
  role: 'organizer' | 'co_organizer' | 'member';
}

interface ActivePlaybookItem {
  token: string;
  ownerId: string;
  label: string;
  groupTag?: string;
  permission: PlaybookPermission;
  isAdmin: boolean;
  invitedEmails: { email: string; deliveryMode: string; sentAt: string }[];
  members: PlaybookMember[];
  memberCount: number;
}

const LINK_ACCESS_OPTIONS: { id: PlaybookPermission; label: string; hint: string }[] = [
  {
    id: 'view_only',
    label: 'View only',
    hint: 'External guests can view the schedule only — no claims or edits.',
  },
  {
    id: 'claim_logistics',
    label: 'Participant',
    hint: 'External guests can claim Who’s On It? spots with no login.',
  },
  {
    id: 'propose_changes',
    label: 'Pitch in & suggest',
    hint: 'Can claim spots, toggle riders, and suggest swaps or updates.',
  },
];

function getAccessOption(perm: PlaybookPermission) {
  return LINK_ACCESS_OPTIONS.find((o) => o.id === perm) || LINK_ACCESS_OPTIONS[1];
}

interface PlaybookModalProps {
  visible: boolean;
  user: User | null;
  defaultStartDate: string;
  initialTemplateId?: PlaybookId | null;
  showGuide: boolean;
  onDismissGuide: () => void;
  onClose: () => void;
  onToast: (msg: string) => void;
  onLaunchPlaybook: (
    plan: GeneratedPlaybookPlan,
    createScopedLink: boolean
  ) => Promise<{ sharePath?: string } | null>;
}

function getOrigin(): string {
  return Platform.OS === 'web' && typeof window !== 'undefined'
    ? window.location.origin
    : 'https://chaoshq-hub.cloud.run';
}

function buildQuickSmsText(label: string, shareUrl: string, personalNote?: string): string {
  if (personalNote && personalNote.trim()) {
    return `Join our ${label} schedule (${personalNote.trim()}): ${shareUrl}`;
  }
  return `Join our ${label} schedule on ChaosHQ (no login needed): ${shareUrl}`;
}

function buildInviteEmailSubject(label: string): string {
  return `You're invited: ${label} on ChaosHQ`;
}

function buildInviteEmailBody(label: string, shareUrl: string, personalNote?: string): string {
  const lines = [
    `Hi!`,
    '',
    `Here is the live schedule for ${label} (no login needed — you'll only see this playbook):`,
    shareUrl,
  ];
  if (personalNote && personalNote.trim()) {
    lines.push('', `Note: ${personalNote.trim()}`);
  }
  lines.push('', 'Tap any open spot to claim a day or toggle riders.');
  return lines.join('\n');
}

/**
 * Family Playbooks gallery, creation wizard, and Edit & Share manager:
 * - Tab 1 ("New Playbook"): Highlights the Top 3 Playbooks upfront, hides the
 *   other 5 under "More ideas to organize around", lets you choose external link
 *   access (View only / Participant / Pitch in & suggest), and launches your
 *   default Email or Messages app to pick contacts directly.
 * - Tab 2 ("My Playbooks"): Change link access, promote joined participants to
 *   Co-Organizers (shared owners), share via Email/Text/Copy Link, and extend
 *   schedules by +2 weeks anytime.
 */
export const PlaybookModal: React.FC<PlaybookModalProps> = ({
  visible,
  user,
  defaultStartDate,
  initialTemplateId,
  showGuide,
  onDismissGuide,
  onClose,
  onToast,
  onLaunchPlaybook,
}) => {
  const [modalTab, setModalTab] = useState<'new' | 'manage'>('new');
  const [selected, setSelected] = useState<PlaybookTemplate | null>(null);
  const [showMoreIdeas, setShowMoreIdeas] = useState(false);
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [weeks, setWeeks] = useState('2');
  const [morningTime, setMorningTime] = useState('07:45');
  const [afternoonTime, setAfternoonTime] = useState('15:15');
  const [morningRidersText, setMorningRidersText] = useState('Maya, Leo, Sam');
  const [afternoonRidersText, setAfternoonRidersText] = useState('Maya, Leo, Sam');
  const [note, setNote] = useState('');
  const [createScopedLink, setCreateScopedLink] = useState(true);
  const [linkPermission, setLinkPermission] = useState<PlaybookPermission>('propose_changes');
  const [launching, setLaunching] = useState(false);
  const [createdShareUrl, setCreatedShareUrl] = useState<string | null>(null);

  // Active Playbooks (Edit & Share tab)
  const [activePlaybooks, setActivePlaybooks] = useState<ActivePlaybookItem[]>([]);
  const [loadingActive, setLoadingActive] = useState(false);
  const [editingPlaybook, setEditingPlaybook] = useState<ActivePlaybookItem | null>(null);
  const [editNoteText, setEditNoteText] = useState('');
  const [extendingToken, setExtendingToken] = useState<string | null>(null);
  const [updatingPermToken, setUpdatingPermToken] = useState<string | null>(null);
  const [busyMemberUid, setBusyMemberUid] = useState<string | null>(null);

  const featuredPlaybooks = useMemo(() => getFeaturedPlaybooks(), []);
  const morePlaybookIdeas = useMemo(() => getMorePlaybookIdeas(), []);

  const parseRiderNames = (raw: string): string[] =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const loadActivePlaybooks = async () => {
    if (!user) {
      setActivePlaybooks([]);
      return;
    }
    setLoadingActive(true);
    try {
      const idToken = await user.getIdToken();
      const [mlRes, sgRes] = await Promise.all([
        fetch('/v1/magic-links', { headers: { Authorization: `Bearer ${idToken}` } }),
        fetch('/v1/shared-groups', { headers: { Authorization: `Bearer ${idToken}` } }),
      ]);
      const links = mlRes.ok
        ? (((await mlRes.json()) as { links?: { token: string; label: string; groupTag?: string; permission: PlaybookPermission }[] }).links || [])
        : [];
      const groups = sgRes.ok
        ? (((await sgRes.json()) as {
            groups?: {
              token: string;
              ownerId: string;
              label: string;
              groupTag?: string;
              permission: PlaybookPermission;
              adminUids?: string[];
              members?: PlaybookMember[];
              invitedEmails?: { email: string; deliveryMode: string; sentAt: string }[];
            }[];
          }).groups || [])
        : [];

      const byToken = new Map<string, ActivePlaybookItem>();
      for (const l of links) {
        byToken.set(l.token, {
          token: l.token,
          ownerId: user.uid,
          label: l.label,
          groupTag: l.groupTag,
          permission: l.permission,
          isAdmin: true,
          invitedEmails: [],
          members: [],
          memberCount: 1,
        });
      }
      for (const g of groups) {
        const isAdmin = g.ownerId === user.uid || (g.adminUids || []).includes(user.uid);
        const members = g.members || [];
        byToken.set(g.token, {
          token: g.token,
          ownerId: g.ownerId,
          label: g.label,
          groupTag: g.groupTag,
          permission: g.permission || 'claim_logistics',
          isAdmin,
          invitedEmails: g.invitedEmails || [],
          members,
          memberCount: members.length || 1,
        });
      }
      const list = Array.from(byToken.values());
      setActivePlaybooks(list);
      if (editingPlaybook) {
        const refreshed = byToken.get(editingPlaybook.token);
        if (refreshed) setEditingPlaybook(refreshed);
      }
    } catch {
      // Offline or server unavailable
    } finally {
      setLoadingActive(false);
    }
  };

  useEffect(() => {
    if (visible) {
      setStartDate(defaultStartDate);
      setCreatedShareUrl(null);
      setShowMoreIdeas(false);
      if (initialTemplateId) {
        const tpl = getPlaybookById(initialTemplateId);
        if (tpl) {
          setModalTab('new');
          chooseTemplate(tpl);
        }
      }
      void loadActivePlaybooks();
    }
  }, [visible, defaultStartDate, initialTemplateId, user]);

  const chooseTemplate = (tpl: PlaybookTemplate) => {
    setSelected(tpl);
    setTitle(tpl.defaultTitle);
    setLocation(tpl.defaultLocation);
    setWeeks(String(tpl.defaultWeeks));
    setMorningTime(tpl.id === 'sports_season' ? '09:30' : '07:45');
    setAfternoonTime(tpl.id === 'sports_season' ? '17:30' : tpl.id === 'after_school' ? '16:00' : '15:15');
    setMorningRidersText('Maya, Leo, Sam');
    setAfternoonRidersText('Maya, Leo, Sam');
    setNote('');
    setCreateScopedLink(true);
    setLinkPermission(tpl.defaultPermission);
    setCreatedShareUrl(null);
  };

  const previewPlan = useMemo(() => {
    if (!selected) return null;
    return generatePlaybookPlan(
      selected.id,
      {
        title,
        location,
        startDate,
        weeks: Number(weeks) || selected.defaultWeeks,
        note,
        morningTime,
        afternoonTime,
        morningRiders: parseRiderNames(morningRidersText),
        afternoonRiders: parseRiderNames(afternoonRidersText),
      },
      'preview'
    );
  }, [selected, title, location, startDate, weeks, note, morningTime, afternoonTime, morningRidersText, afternoonRidersText]);

  if (!visible) return null;

  const handleLaunch = async () => {
    if (!selected || launching) return;
    setLaunching(true);
    try {
      const plan = {
        ...generatePlaybookPlan(selected.id, {
          title,
          location,
          startDate,
          weeks: Number(weeks) || selected.defaultWeeks,
          note,
          morningTime,
          afternoonTime,
          morningRiders: parseRiderNames(morningRidersText),
          afternoonRiders: parseRiderNames(afternoonRidersText),
        }),
        permission: linkPermission,
      };
      const res = await onLaunchPlaybook(plan, createScopedLink);
      if (res?.sharePath) {
        setCreatedShareUrl(`${getOrigin()}${res.sharePath}`);
        void loadActivePlaybooks();
      } else {
        setSelected(null);
        onClose();
      }
    } finally {
      setLaunching(false);
    }
  };

  const handleShareCreatedLink = async () => {
    if (!createdShareUrl || !selected) return;
    const outcome = await shareOrCopyText({
      title: `ChaosHQ — ${title || selected.defaultTitle}`,
      text: `Join our ${title || selected.defaultTitle} schedule (no login needed, shows only these runs): ${createdShareUrl}`,
    });
    if (outcome === 'copied') onToast('Copied Playbook link!');
  };

  const handleExtendActive = async (pb: ActivePlaybookItem) => {
    if (!user || extendingToken) return;
    setExtendingToken(pb.token);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/v1/shared-groups/${encodeURIComponent(pb.token)}/extend`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ weeks: 2 }),
      });
      const body = (await res.json().catch(() => ({}))) as { createdCount?: number; error?: string };
      if (!res.ok) {
        onToast(body.error || 'Could not extend this playbook.');
        return;
      }
      onToast(`Extended "${pb.label}" by 2 weeks (${body.createdCount || 0} open runs added).`);
    } finally {
      setExtendingToken(null);
    }
  };

  const handleUpdatePermission = async (pb: ActivePlaybookItem, nextPerm: PlaybookPermission) => {
    if (!user || updatingPermToken || pb.permission === nextPerm) return;
    setUpdatingPermToken(pb.token);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/v1/magic-links/${encodeURIComponent(pb.token)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ permission: nextPerm }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onToast(body.error || 'Could not update link access.');
        return;
      }
      setActivePlaybooks((prev) =>
        prev.map((item) => (item.token === pb.token ? { ...item, permission: nextPerm } : item))
      );
      setEditingPlaybook((cur) => (cur && cur.token === pb.token ? { ...cur, permission: nextPerm } : cur));
      onToast(`Link access updated to ${getAccessOption(nextPerm).label}.`);
    } finally {
      setUpdatingPermToken(null);
    }
  };

  const handleToggleCoOrganizer = async (pb: ActivePlaybookItem, targetUid: string, promote: boolean) => {
    if (!user || busyMemberUid) return;
    setBusyMemberUid(targetUid);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/v1/shared-groups/${encodeURIComponent(pb.token)}/co-organizer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ targetUid, promote }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        group?: { members?: PlaybookMember[] };
        error?: string;
      };
      if (!res.ok) {
        onToast(body.error || 'Could not update role.');
        return;
      }
      const nextMembers = body.group?.members || pb.members.map((m) =>
        m.uid === targetUid ? { ...m, role: promote ? ('co_organizer' as const) : ('member' as const) } : m
      );
      setActivePlaybooks((prev) =>
        prev.map((item) =>
          item.token === pb.token ? { ...item, members: nextMembers, memberCount: nextMembers.length || 1 } : item
        )
      );
      setEditingPlaybook((cur) =>
        cur && cur.token === pb.token ? { ...cur, members: nextMembers, memberCount: nextMembers.length || 1 } : cur
      );
      onToast(promote ? 'Promoted to Co-Organizer (shared owner)!' : 'Changed back to Participant.');
    } finally {
      setBusyMemberUid(null);
    }
  };

  const resetAndClose = () => {
    setSelected(null);
    setEditingPlaybook(null);
    setCreatedShareUrl(null);
    onClose();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={resetAndClose}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessible aria-modal={true} role="dialog">
          <BrandAccentBar height={3} />
          <View style={styles.headerRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              {((selected && !createdShareUrl) || editingPlaybook) && (
                <Pressable
                  onPress={() => {
                    setSelected(null);
                    setEditingPlaybook(null);
                  }}
                  style={styles.backBtn}
                >
                  <Ionicons name="arrow-back" size={18} color={COLORS.inkPrimary} />
                </Pressable>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.kicker}>Family Playbooks</Text>
                <Text style={styles.title}>
                  {createdShareUrl
                    ? `${title || selected?.name} is ready!`
                    : editingPlaybook
                    ? `Edit & Invite · ${editingPlaybook.label}`
                    : selected
                    ? `Set up ${selected.name}`
                    : modalTab === 'manage'
                    ? 'My Active Playbooks'
                    : 'Start a pre-built workflow'}
                </Text>
              </View>
            </View>
            <Pressable onPress={resetAndClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={COLORS.inkSecondary} />
            </Pressable>
          </View>

          {!selected && !createdShareUrl && !editingPlaybook && (
            <View style={{ flexDirection: 'row', gap: 6, backgroundColor: COLORS.subtle, padding: 4, borderRadius: 10 }}>
              <Pressable
                style={{
                  flex: 1,
                  paddingVertical: 7,
                  borderRadius: 8,
                  alignItems: 'center',
                  backgroundColor: modalTab === 'new' ? COLORS.surface : 'transparent',
                }}
                onPress={() => setModalTab('new')}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: modalTab === 'new' ? COLORS.inkPrimary : COLORS.inkMuted }}>
                  New Playbook
                </Text>
              </Pressable>
              <Pressable
                style={{
                  flex: 1,
                  paddingVertical: 7,
                  borderRadius: 8,
                  alignItems: 'center',
                  backgroundColor: modalTab === 'manage' ? COLORS.surface : 'transparent',
                }}
                onPress={() => {
                  setModalTab('manage');
                  void loadActivePlaybooks();
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: modalTab === 'manage' ? COLORS.inkPrimary : COLORS.inkMuted }}>
                  My Playbooks ({activePlaybooks.length})
                </Text>
              </Pressable>
            </View>
          )}

          {createdShareUrl ? (
            <ScrollView style={{ maxHeight: 480 }} contentContainerStyle={{ gap: 12, marginTop: 4 }}>
              <Text style={styles.subtitle}>
                Your runs and Who's On It? spots are on the calendar. Anyone with this link sees only this playbook — never your other family plans.
              </Text>
              <View style={styles.accessBadge}>
                <Ionicons name="shield-checkmark-outline" size={14} color={COLORS.sage} />
                <Text style={styles.accessBadgeText}>
                  Link access: {getAccessOption(linkPermission).label} · External guests (not shared owners)
                </Text>
              </View>
              <View style={styles.urlBox}>
                <Text style={styles.urlText} selectable>
                  {createdShareUrl}
                </Text>
              </View>

              <View style={[styles.guideBox, { backgroundColor: COLORS.sageBg, borderColor: COLORS.sageBorder }]}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: COLORS.inkPrimary }}>
                  Share with your phone's default app
                </Text>
                <Text style={{ fontSize: 12, color: COLORS.inkSecondary, lineHeight: 17 }}>
                  Tap below to open Email or Messages and pick contacts directly, or copy the link.
                </Text>
                <View style={styles.shareActionRow}>
                  <Pressable
                    style={[styles.primaryBtn, styles.shareActionBtn]}
                    onPress={() => {
                      const label = title || selected?.defaultTitle || 'Playbook';
                      openMailComposer(
                        buildInviteEmailSubject(label),
                        buildInviteEmailBody(label, createdShareUrl, note)
                      );
                    }}
                  >
                    <Ionicons name="mail-outline" size={14} color="#FFFFFF" />
                    <Text style={styles.shareActionBtnText} numberOfLines={1}>Email</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.sageBtn, styles.shareActionBtn]}
                    onPress={() =>
                      openSmsComposer(
                        [],
                        buildQuickSmsText(title || selected?.defaultTitle || 'Playbook', createdShareUrl, note)
                      )
                    }
                  >
                    <Ionicons name="chatbubble-outline" size={14} color="#FFFFFF" />
                    <Text style={styles.shareActionBtnText} numberOfLines={1}>Text</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.secondaryBtn, styles.shareActionBtn, styles.shareActionCopyBtn]}
                    onPress={handleShareCreatedLink}
                  >
                    <Ionicons name="copy-outline" size={14} color={COLORS.inkPrimary} />
                    <Text style={styles.shareActionSecondaryText} numberOfLines={1}>Copy Link</Text>
                  </Pressable>
                </View>
              </View>

              <Pressable style={[styles.secondaryBtn, { width: '100%' }]} onPress={resetAndClose}>
                <Text style={styles.secondaryBtnText}>Done</Text>
              </Pressable>
            </ScrollView>
          ) : editingPlaybook ? (
            <ScrollView style={{ maxHeight: 500 }} contentContainerStyle={{ gap: 12 }}>
              <View style={styles.urlBox}>
                <Text style={styles.urlText} selectable>
                  {`${getOrigin()}/share/${editingPlaybook.token}`}
                </Text>
              </View>

              {/* Link access level (External / Participant / Pitch in & suggest) */}
              <View style={styles.accessCard}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <Text style={styles.toggleTitle}>Link access (external guests)</Text>
                  <Text style={styles.accessMicroTag}>Not shared owners</Text>
                </View>
                <View style={styles.accessPillRow}>
                  {LINK_ACCESS_OPTIONS.map((opt) => {
                    const active = editingPlaybook.permission === opt.id;
                    return (
                      <Pressable
                        key={opt.id}
                        style={[
                          styles.accessPill,
                          active && styles.accessPillActive,
                          (!editingPlaybook.isAdmin || updatingPermToken === editingPlaybook.token) && { opacity: 0.7 },
                        ]}
                        disabled={!editingPlaybook.isAdmin || updatingPermToken === editingPlaybook.token}
                        onPress={() => handleUpdatePermission(editingPlaybook, opt.id)}
                      >
                        <Text
                          style={[styles.accessPillText, active && styles.accessPillTextActive]}
                          numberOfLines={1}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.toggleSub}>{getAccessOption(editingPlaybook.permission).hint}</Text>
              </View>

              <View style={[styles.guideBox, { backgroundColor: COLORS.sageBg, borderColor: COLORS.sageBorder }]}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: COLORS.inkPrimary }}>
                  Share from your default app
                </Text>
                <TextInput
                  style={[styles.input, { backgroundColor: COLORS.surface }]}
                  value={editNoteText}
                  onChangeText={setEditNoteText}
                  placeholder="Optional note (e.g., Tap any open spot to claim a day!)"
                  maxLength={200}
                />
                <View style={styles.shareActionRow}>
                  <Pressable
                    style={[styles.primaryBtn, styles.shareActionBtn]}
                    onPress={() => {
                      const shareUrl = `${getOrigin()}/share/${editingPlaybook.token}`;
                      openMailComposer(
                        buildInviteEmailSubject(editingPlaybook.label),
                        buildInviteEmailBody(editingPlaybook.label, shareUrl, editNoteText)
                      );
                    }}
                  >
                    <Ionicons name="mail-outline" size={14} color="#FFFFFF" />
                    <Text style={styles.shareActionBtnText} numberOfLines={1}>Email</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.sageBtn, styles.shareActionBtn]}
                    onPress={() =>
                      openSmsComposer(
                        [],
                        buildQuickSmsText(
                          editingPlaybook.label,
                          `${getOrigin()}/share/${editingPlaybook.token}`,
                          editNoteText
                        )
                      )
                    }
                  >
                    <Ionicons name="chatbubble-outline" size={14} color="#FFFFFF" />
                    <Text style={styles.shareActionBtnText} numberOfLines={1}>Text</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.secondaryBtn, styles.shareActionBtn, styles.shareActionCopyBtn]}
                    onPress={async () => {
                      const url = `${getOrigin()}/share/${editingPlaybook.token}`;
                      await shareOrCopyText({
                        title: `ChaosHQ — ${editingPlaybook.label}`,
                        text: `Join our ${editingPlaybook.label} schedule (no login needed): ${url}`,
                      });
                      onToast('Copied Playbook link!');
                    }}
                  >
                    <Ionicons name="copy-outline" size={14} color={COLORS.inkPrimary} />
                    <Text style={styles.shareActionSecondaryText} numberOfLines={1}>Copy Link</Text>
                  </Pressable>
                </View>
              </View>

              {/* People & Shared Owners (Co-Organizers) */}
              <View style={styles.accessCard}>
                <Text style={styles.toggleTitle}>People & Shared Owners</Text>
                {editingPlaybook.members.filter((m) => m.uid !== editingPlaybook.ownerId).length === 0 ? (
                  <Text style={styles.toggleSub}>
                    People with the link stay external guests. Anyone who signs in and taps "Add to My Board" appears here so you can promote them to Co-Organizer (shared owner) anytime.
                  </Text>
                ) : (
                  <View style={{ gap: 8, marginTop: 2 }}>
                    {editingPlaybook.members.map((m) => {
                      const isOwner = m.uid === editingPlaybook.ownerId || m.role === 'organizer';
                      const isCoOrg = m.role === 'co_organizer';
                      const canToggle = editingPlaybook.isAdmin && !isOwner && m.uid !== user?.uid;
                      return (
                        <View key={m.uid} style={styles.memberRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 13, fontWeight: '600', color: COLORS.inkPrimary }}>
                              {m.name || m.email || 'Participant'}
                            </Text>
                            <Text style={{ fontSize: 11, color: isCoOrg || isOwner ? COLORS.sage : COLORS.inkMuted, fontWeight: '600' }}>
                              {isOwner ? 'Owner' : isCoOrg ? 'Co-Organizer (Shared Owner)' : 'Participant'}
                            </Text>
                          </View>
                          {canToggle && (
                            <Pressable
                              style={[
                                styles.roleToggleBtn,
                                isCoOrg && { backgroundColor: COLORS.sageBg, borderColor: COLORS.sageBorder },
                                busyMemberUid === m.uid && { opacity: 0.6 },
                              ]}
                              disabled={busyMemberUid === m.uid}
                              onPress={() => handleToggleCoOrganizer(editingPlaybook, m.uid, !isCoOrg)}
                            >
                              <Text style={[styles.roleToggleBtnText, isCoOrg && { color: COLORS.sage }]}>
                                {isCoOrg ? 'Set Participant' : 'Make Co-Organizer'}
                              </Text>
                            </Pressable>
                          )}
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>

              {editingPlaybook.isAdmin && (
                <Pressable
                  style={[styles.secondaryBtn, { backgroundColor: COLORS.sageBg, borderColor: COLORS.sageBorder, width: '100%' }]}
                  onPress={() => handleExtendActive(editingPlaybook)}
                  disabled={extendingToken === editingPlaybook.token}
                >
                  <Ionicons name="calendar-outline" size={14} color={COLORS.sage} />
                  <Text style={[styles.secondaryBtnText, { color: COLORS.sage }]}>
                    {extendingToken === editingPlaybook.token ? 'Extending...' : '+ Extend 2 Weeks'}
                  </Text>
                </Pressable>
              )}

              <Pressable style={[styles.secondaryBtn, { width: '100%' }]} onPress={resetAndClose}>
                <Text style={styles.secondaryBtnText}>Done</Text>
              </Pressable>

              {editingPlaybook.invitedEmails.length > 0 && (
                <View style={{ gap: 5 }}>
                  <Text style={styles.label}>Previously invited ({editingPlaybook.invitedEmails.length})</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {editingPlaybook.invitedEmails.map((inv) => (
                      <View
                        key={inv.email}
                        style={{
                          backgroundColor: COLORS.subtle,
                          paddingHorizontal: 9,
                          paddingVertical: 4,
                          borderRadius: 999,
                        }}
                      >
                        <Text style={{ fontSize: 12, color: COLORS.inkPrimary, fontWeight: '600' }}>
                          {inv.email}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </ScrollView>
          ) : !selected && modalTab === 'manage' ? (
            <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={styles.grid}>
              {showGuide && (
                <View style={styles.guideBox}>
                  <View style={styles.guideHeader}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                      <Ionicons name="compass-outline" size={15} color={COLORS.slate} />
                      <Text style={styles.guideTitle}>Managing Playbooks & Invites</Text>
                    </View>
                    <Pressable style={styles.guideDismiss} onPress={onDismissGuide}>
                      <Text style={styles.guideDismissText}>Got it</Text>
                    </Pressable>
                  </View>
                  <View style={styles.guideStepsRow}>
                    <Text style={styles.guideStepText}>
                      <Text style={{ fontWeight: '700' }}>1. Invite anytime:</Text> Tap any Playbook below to launch your default Messages or Email app with the link ready to send.
                    </Text>
                    <Text style={styles.guideStepText}>
                      <Text style={{ fontWeight: '700' }}>2. Extend in 1 tap:</Text> Organizers & Co-Organizers can add +2 fresh weeks without re-entering riders.
                    </Text>
                    <Text style={styles.guideStepText}>
                      <Text style={{ fontWeight: '700' }}>3. Promote Co-Organizers:</Text> Visit Heads-Up → Shared Carpools to share admin duties with a neighbor.
                    </Text>
                  </View>
                </View>
              )}
              {!user ? (
                <Text style={styles.subtitle}>Sign in with Google to view and invite people to your active Playbooks.</Text>
              ) : loadingActive ? (
                <Text style={styles.subtitle}>Loading your active playbooks...</Text>
              ) : activePlaybooks.length === 0 ? (
                <View style={{ gap: 8, paddingVertical: 12 }}>
                  <Text style={styles.subtitle}>
                    You haven't launched a Playbook with a share link yet. Start one from the New Playbook tab!
                  </Text>
                  <Pressable style={[styles.primaryBtn, { alignSelf: 'flex-start' }]} onPress={() => setModalTab('new')}>
                    <Text style={styles.primaryBtnText}>Browse Playbooks</Text>
                  </Pressable>
                </View>
              ) : (
                activePlaybooks.map((pb) => (
                  <Pressable
                    key={pb.token}
                    style={styles.tplCard}
                    onPress={() => {
                      setEditingPlaybook(pb);
                      setEditNoteText('');
                    }}
                  >
                    <View style={styles.tplIcon}>
                      <Ionicons name="people-outline" size={18} color={COLORS.sage} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.tplName}>{pb.label}</Text>
                      <Text style={styles.tplTagline}>
                        {pb.memberCount} {pb.memberCount === 1 ? 'member' : 'members'} · Tap to message, email, or extend
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={COLORS.inkMuted} />
                  </Pressable>
                ))
              )}
            </ScrollView>
          ) : !selected ? (
            <ScrollView style={{ maxHeight: 480 }} contentContainerStyle={styles.grid}>
              {showGuide && (
                <View style={styles.guideBox}>
                  <View style={styles.guideHeader}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                      <Ionicons name="compass-outline" size={15} color={COLORS.slate} />
                      <Text style={styles.guideTitle}>How Playbooks save you hours</Text>
                    </View>
                    <Pressable style={styles.guideDismiss} onPress={onDismissGuide}>
                      <Text style={styles.guideDismissText}>Got it</Text>
                    </Pressable>
                  </View>
                  <View style={styles.guideStepsRow}>
                    <Text style={styles.guideStepText}>
                      <Text style={{ fontWeight: '700' }}>1. Start with a top routine</Text> — Carpool, Sports Season, or Sitter Night
                    </Text>
                    <Text style={styles.guideStepText}>
                      <Text style={{ fontWeight: '700' }}>2. Auto-build runs</Text> with Who's On It? spots ready to claim
                    </Text>
                    <Text style={styles.guideStepText}>
                      <Text style={{ fontWeight: '700' }}>3. Invite by email or text</Text> — neighbors see ONLY that playbook (no login!)
                    </Text>
                  </View>
                </View>
              )}

              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionKicker}>TOP 3 TO START WITH</Text>
                <Text style={styles.sectionHint}>30-second setup</Text>
              </View>

              {featuredPlaybooks.map((tpl) => (
                <Pressable
                  key={tpl.id}
                  style={styles.featuredCard}
                  onPress={() => chooseTemplate(tpl)}
                >
                  <View style={styles.tplIcon}>
                    <Ionicons
                      name={tpl.icon as keyof typeof Ionicons.glyphMap}
                      size={19}
                      color={COLORS.primary}
                    />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={styles.tplTitleRow}>
                      <Text style={styles.tplName}>{tpl.name}</Text>
                      {tpl.badge ? (
                        <View style={styles.featuredBadge}>
                          <Text style={styles.featuredBadgeText}>{tpl.badge}</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.tplTagline}>{tpl.outcome}</Text>
                    <View style={styles.featuredMetaRow}>
                      <Text style={styles.setupTimeText}>{tpl.setupTime} setup</Text>
                      <Text style={styles.kickstartCta}>Kickstart →</Text>
                    </View>
                  </View>
                </Pressable>
              ))}

              <Pressable
                style={styles.moreIdeasToggle}
                onPress={() => setShowMoreIdeas((cur) => !cur)}
                accessibilityRole="button"
                accessibilityState={{ expanded: showMoreIdeas }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="bulb-outline" size={15} color={COLORS.amber} />
                    <Text style={styles.moreIdeasTitle}>
                      More ideas to organize around ({morePlaybookIdeas.length})
                    </Text>
                  </View>
                  {!showMoreIdeas && (
                    <Text style={styles.moreIdeasPreview} numberOfLines={1}>
                      {morePlaybookIdeas.map((t) => t.name).join(' · ')}
                    </Text>
                  )}
                </View>
                <View style={styles.moreIdeasChevron}>
                  <Text style={styles.moreIdeasChevronText}>
                    {showMoreIdeas ? 'Hide' : 'Explore'}
                  </Text>
                  <Ionicons
                    name={showMoreIdeas ? 'chevron-up' : 'chevron-down'}
                    size={15}
                    color={COLORS.inkSecondary}
                  />
                </View>
              </Pressable>

              {showMoreIdeas && (
                <View style={styles.moreIdeasList}>
                  {morePlaybookIdeas.map((tpl) => (
                    <Pressable
                      key={tpl.id}
                      style={styles.ideaCard}
                      onPress={() => chooseTemplate(tpl)}
                    >
                      <View style={styles.ideaIcon}>
                        <Ionicons
                          name={tpl.icon as keyof typeof Ionicons.glyphMap}
                          size={16}
                          color={COLORS.inkPrimary}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.ideaName}>{tpl.name}</Text>
                        <Text style={styles.ideaTagline}>{tpl.outcome}</Text>
                      </View>
                      <View style={styles.ideaKickstartPill}>
                        <Text style={styles.ideaKickstartText}>Start</Text>
                        <Ionicons name="arrow-forward" size={12} color={COLORS.triage} />
                      </View>
                    </Pressable>
                  ))}
                </View>
              )}
            </ScrollView>
          ) : (
            <ScrollView style={{ maxHeight: 480 }} contentContainerStyle={{ gap: 10 }}>
              <Text style={styles.subtitle}>{selected.tagline}</Text>

              <Text style={styles.label}>Playbook name</Text>
              <TextInput
                style={styles.input}
                value={title}
                onChangeText={setTitle}
                placeholder={selected.defaultTitle}
                maxLength={80}
              />

              <Text style={styles.label}>Location</Text>
              <TextInput
                style={styles.input}
                value={location}
                onChangeText={setLocation}
                placeholder={selected.defaultLocation}
                maxLength={140}
              />

              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Start date (YYYY-MM-DD)</Text>
                  <TextInput
                    style={styles.input}
                    value={startDate}
                    onChangeText={setStartDate}
                    placeholder="2027-01-04"
                    maxLength={10}
                  />
                </View>
                {selected.usesWeeks && (
                  <View style={{ width: 110 }}>
                    <Text style={styles.label}>Weeks (1–{selected.maxWeeks})</Text>
                    <TextInput
                      style={styles.input}
                      value={weeks}
                      onChangeText={setWeeks}
                      keyboardType="numeric"
                      maxLength={2}
                    />
                  </View>
                )}
              </View>

              {(selected.id === 'school_carpool' || selected.id === 'sports_season') && (
                <View style={styles.twoCol}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>
                      {selected.id === 'school_carpool' ? 'Drop-off time' : 'Saturday game time'}
                    </Text>
                    <TextInput
                      style={styles.input}
                      value={morningTime}
                      onChangeText={setMorningTime}
                      placeholder="07:45"
                      maxLength={5}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>
                      {selected.id === 'school_carpool' ? 'Pick-up time' : 'Practice time'}
                    </Text>
                    <TextInput
                      style={styles.input}
                      value={afternoonTime}
                      onChangeText={setAfternoonTime}
                      placeholder="15:15"
                      maxLength={5}
                    />
                  </View>
                </View>
              )}

              {selected.id === 'school_carpool' && (
                <View style={{ gap: 8 }}>
                  <View>
                    <Text style={styles.label}>Morning Drop-Off riders (comma-separated)</Text>
                    <TextInput
                      style={styles.input}
                      value={morningRidersText}
                      onChangeText={setMorningRidersText}
                      placeholder="e.g., Maya, Leo, Sam"
                      maxLength={140}
                    />
                  </View>
                  <View>
                    <Text style={styles.label}>Afternoon Pick-Up riders (can differ from AM)</Text>
                    <TextInput
                      style={styles.input}
                      value={afternoonRidersText}
                      onChangeText={setAfternoonRidersText}
                      placeholder="e.g., Maya, Leo (leave blank to match AM)"
                      maxLength={140}
                    />
                  </View>
                </View>
              )}

              <Text style={styles.label}>Notes for everyone (riders, gear, allergies, porch)</Text>
              <TextInput
                style={[styles.input, { minHeight: 62, textAlignVertical: 'top' }]}
                value={note}
                onChangeText={setNote}
                placeholder={selected.defaultNotePlaceholder}
                multiline
                maxLength={400}
              />

              <View style={[styles.toggleBox, { flexDirection: 'column', alignItems: 'stretch', gap: 10 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.toggleTitle}>Create scoped Magic Link</Text>
                    <Text style={styles.toggleSub}>
                      Only shows this playbook to {selected.shareAudience.toLowerCase()} — hides all other family plans.
                    </Text>
                  </View>
                  <Switch value={createScopedLink} onValueChange={setCreateScopedLink} />
                </View>

                {createScopedLink && (
                  <View style={{ gap: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: COLORS.sageBorder }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <Text style={styles.label}>Who gets this link can:</Text>
                      <Text style={styles.accessMicroTag}>Not shared owners</Text>
                    </View>
                    <View style={styles.accessPillRow}>
                      {LINK_ACCESS_OPTIONS.map((opt) => {
                        const active = linkPermission === opt.id;
                        return (
                          <Pressable
                            key={opt.id}
                            style={[styles.accessPill, active && styles.accessPillActive]}
                            onPress={() => setLinkPermission(opt.id)}
                          >
                            <Text
                              style={[styles.accessPillText, active && styles.accessPillTextActive]}
                              numberOfLines={1}
                            >
                              {opt.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <Text style={styles.toggleSub}>
                      {getAccessOption(linkPermission).hint} You stay the only owner — promote a Co-Organizer anytime in My Playbooks.
                    </Text>
                  </View>
                )}
              </View>

              {previewPlan && (
                <View style={styles.previewPill}>
                  <Ionicons name="sparkles-outline" size={14} color={COLORS.sage} />
                  <Text style={styles.previewText}>
                    Creates {previewPlan.events.length} {previewPlan.events.length === 1 ? 'plan' : 'plans'}
                    {previewPlan.tasks.length > 0 ? ` + ${previewPlan.tasks.length} Don't Forget reminder` : ''} with pre-attached Who's On It? spots.
                  </Text>
                </View>
              )}

              <View style={styles.footerRow}>
                <Pressable style={styles.secondaryBtn} onPress={() => setSelected(null)}>
                  <Text style={styles.secondaryBtnText}>Back</Text>
                </Pressable>
                <Pressable
                  style={[styles.primaryBtn, launching && { opacity: 0.7 }]}
                  onPress={handleLaunch}
                  disabled={launching}
                >
                  <Ionicons name="rocket-outline" size={15} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>
                    {launching ? 'Setting up...' : 'Create Playbook'}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,28,48,0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 540,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.card,
    padding: 20,
    gap: 10,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  backBtn: { padding: 4 },
  closeBtn: { padding: 4 },
  kicker: { fontFamily: FONTS.body, fontSize: 11, fontWeight: '700', color: COLORS.primary, textTransform: 'uppercase', letterSpacing: 0.5 },
  title: { fontFamily: FONTS.display, fontSize: 22, fontWeight: '700', color: COLORS.inkPrimary, letterSpacing: -0.2 },
  subtitle: { fontFamily: FONTS.body, fontSize: 13, color: COLORS.inkSecondary, lineHeight: 19 },
  grid: { gap: 8, paddingBottom: 8 },
  tplCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: RADII.card,
    padding: 11,
  },
  tplIcon: {
    width: 36,
    height: 36,
    borderRadius: RADII.control,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tplName: { fontFamily: FONTS.body, fontSize: 14, fontWeight: '700', color: COLORS.inkPrimary },
  tplTagline: { fontFamily: FONTS.body, fontSize: 12, color: COLORS.inkSecondary, marginTop: 2, lineHeight: 17 },
  label: { fontFamily: FONTS.body, fontSize: 12, fontWeight: '600', color: COLORS.inkSecondary },
  input: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.canvas,
    borderRadius: RADII.control,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontFamily: FONTS.body,
    fontSize: 13,
    color: COLORS.inkPrimary,
  },
  twoCol: { flexDirection: 'row', gap: 10 },
  toggleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.sageBg,
    borderWidth: 1,
    borderColor: COLORS.sageBorder,
    borderRadius: 10,
    padding: 10,
    marginTop: 2,
  },
  toggleTitle: { fontSize: 13, fontWeight: '700', color: COLORS.inkPrimary },
  toggleSub: { fontSize: 11, color: COLORS.inkSecondary, marginTop: 1, lineHeight: 16 },
  previewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.subtle,
    borderRadius: 9,
    padding: 9,
  },
  previewText: { flex: 1, fontSize: 12, fontWeight: '600', color: COLORS.inkPrimary },
  urlBox: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 10,
    padding: 12,
  },
  urlText: { fontSize: 12, fontWeight: '600', color: COLORS.inkPrimary },
  footerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 6 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADII.control,
  },
  sageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.sage,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADII.control,
  },
  primaryBtnText: { color: COLORS.onPrimary, fontSize: 13, fontWeight: '700', fontFamily: FONTS.body },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: RADII.control,
  },
  secondaryBtnText: { color: COLORS.inkPrimary, fontSize: 13, fontWeight: '600', fontFamily: FONTS.body },
  guideBox: {
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.card,
    padding: 12,
    gap: 8,
  },
  guideHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  guideTitle: { fontSize: 13, fontWeight: '700', color: COLORS.inkPrimary, fontFamily: FONTS.body },
  guideDismiss: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADII.full,
  },
  guideDismissText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  guideStepsRow: { gap: 4 },
  guideStepText: { fontSize: 12, color: COLORS.inkSecondary, lineHeight: 17, fontFamily: FONTS.body },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  sectionKicker: {
    fontFamily: FONTS.body,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
    letterSpacing: 0.5,
  },
  sectionHint: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.inkMuted,
  },
  featuredCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.card,
    padding: 13,
  },
  tplTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  featuredBadge: {
    backgroundColor: COLORS.triageBg,
    borderWidth: 1,
    borderColor: COLORS.triageBorder,
    borderRadius: RADII.full,
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  featuredBadgeText: {
    fontFamily: FONTS.body,
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.triage,
  },
  featuredMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 5,
  },
  setupTimeText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.inkMuted,
  },
  kickstartCta: {
    fontFamily: FONTS.body,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  moreIdeasToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.control,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 4,
  },
  moreIdeasTitle: {
    fontFamily: FONTS.body,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  moreIdeasPreview: {
    fontFamily: FONTS.body,
    fontSize: 11.5,
    color: COLORS.inkSecondary,
  },
  moreIdeasChevron: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.full,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  moreIdeasChevronText: {
    fontFamily: FONTS.body,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  moreIdeasList: {
    gap: 7,
  },
  ideaCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: RADII.control,
    padding: 10,
  },
  ideaIcon: {
    width: 32,
    height: 32,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ideaName: { fontFamily: FONTS.body, fontSize: 13, fontWeight: '700', color: COLORS.inkPrimary },
  ideaTagline: { fontFamily: FONTS.body, fontSize: 11.5, color: COLORS.inkSecondary, marginTop: 1, lineHeight: 16 },
  ideaKickstartPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: RADII.full,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  ideaKickstartText: {
    fontFamily: FONTS.body,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  shareActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  shareActionBtn: {
    flex: 1,
    minWidth: 72,
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 10,
    gap: 4,
  },
  shareActionCopyBtn: {
    flex: 1.45,
    minWidth: 98,
  },
  shareActionBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  shareActionSecondaryText: {
    color: COLORS.inkPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  accessBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.sageBg,
    borderWidth: 1,
    borderColor: COLORS.sageBorder,
    borderRadius: RADII.control,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  accessBadgeText: {
    flex: 1,
    fontFamily: FONTS.body,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.sage,
  },
  accessCard: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: RADII.control,
    padding: 12,
    gap: 7,
  },
  accessMicroTag: {
    fontFamily: FONTS.body,
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.sage,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.sageBorder,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADII.full,
  },
  accessPillRow: {
    flexDirection: 'row',
    gap: 6,
  },
  accessPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.control,
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  accessPillActive: {
    backgroundColor: COLORS.inkPrimary,
    borderColor: COLORS.inkPrimary,
  },
  accessPillText: {
    fontFamily: FONTS.body,
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
  accessPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSubtle,
  },
  roleToggleBtn: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  roleToggleBtnText: {
    fontFamily: FONTS.body,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
});
