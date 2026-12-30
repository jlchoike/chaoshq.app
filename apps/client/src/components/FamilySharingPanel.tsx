import React, { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { User } from 'firebase/auth';
import { COLORS } from '../theme';
import {
  enableHeadsUpAlerts,
  getPushNotificationStatus,
  sendTestHeadsUpNotification,
  type PushStatus,
} from '../utils/pushNotifications';
import { shareOrCopyText } from '../utils/pwa';
import type { InstallMode } from '../services/pwaInstall';

interface HouseholdInfo {
  household: {
    id: string;
    name: string;
    ownerId?: string;
    members: { uid: string; name: string; email: string; role: string }[];
    inviteCode: string;
    emailAlias: string;
  };
  emailAddress: string;
  invitePath: string;
  maxMembers: number;
}

interface MagicLinkItem {
  token: string;
  label: string;
  permission: 'view_only' | 'claim_logistics' | 'propose_changes';
  expiresAt: string;
}

interface SharedGroupItem {
  token: string;
  ownerId: string;
  label: string;
  groupTag?: string;
  adminUids: string[];
  followerUids: string[];
  members: { uid: string; name: string; email: string; role: 'organizer' | 'co_organizer' | 'member' }[];
}

interface FamilySharingPanelProps {
  user: User | null;
  installMode: InstallMode;
  onOpenInstallGuide: () => void;
  onToast: (msg: string) => void;
}

const PERM_OPTIONS: { id: MagicLinkItem['permission']; label: string }[] = [
  { id: 'view_only', label: 'View only' },
  { id: 'claim_logistics', label: 'Can pitch in' },
  { id: 'propose_changes', label: 'Pitch in & suggest' },
];

/**
 * Houses the family PWA power features in one calm section on Heads-Up:
 * 1) Heads-Up Phone Alerts (Web Push + test notice + iOS Home Screen nudge)
 * 2) Multi-Member Household Invite (up to 6 members)
 * 3) Zero-Login Magic Links (/share/[token]) for grandparents & sitters
 * 4) Shared Carpools & Co-Organizers (multi-family carpool governance)
 * 5) Private Email-to-Inbox address (inbox+<alias>@chaoshq.app)
 */
export const FamilySharingPanel: React.FC<FamilySharingPanelProps> = ({
  user,
  installMode,
  onOpenInstallGuide,
  onToast,
}) => {
  const isIOSNotInstalled = installMode === 'ios_safari';
  const [pushStatus, setPushStatus] = useState<PushStatus>(() =>
    getPushNotificationStatus(isIOSNotInstalled)
  );
  const [pushBusy, setPushBusy] = useState(false);

  const [householdInfo, setHouseholdInfo] = useState<HouseholdInfo | null>(null);
  const [magicLinks, setMagicLinks] = useState<MagicLinkItem[]>([]);
  const [sharedGroups, setSharedGroups] = useState<SharedGroupItem[]>([]);
  const [channels, setChannels] = useState<{
    push: { configured: boolean; mode: string };
    email: { configured: boolean; mode: string };
    sms: { configured: boolean; mode: string };
  } | null>(null);
  const [busyGroupAction, setBusyGroupAction] = useState<string | null>(null);
  const [confirmTransferKey, setConfirmTransferKey] = useState<string | null>(null);
  const [linkLabel, setLinkLabel] = useState('Grandma & Carpool');
  const [linkPerm, setLinkPerm] = useState<MagicLinkItem['permission']>('claim_logistics');
  const [creatingLink, setCreatingLink] = useState(false);

  useEffect(() => {
    setPushStatus(getPushNotificationStatus(isIOSNotInstalled));
  }, [isIOSNotInstalled]);

  useEffect(() => {
    let cancelled = false;
    fetch('/v1/notifications/channels')
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (!cancelled && body) setChannels(body);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setHouseholdInfo(null);
      setMagicLinks([]);
      setSharedGroups([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const token = await user.getIdToken();
        const qs = new URLSearchParams({
          name: user.displayName || '',
          email: user.email || '',
        });
        const [hRes, mlRes, sgRes] = await Promise.all([
          fetch(`/v1/household?${qs.toString()}`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch('/v1/magic-links', {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch('/v1/shared-groups', {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);
        if (!cancelled && hRes.ok) {
          setHouseholdInfo((await hRes.json()) as HouseholdInfo);
        }
        if (!cancelled && mlRes.ok) {
          const mlBody = (await mlRes.json()) as { links?: MagicLinkItem[] };
          setMagicLinks(Array.isArray(mlBody.links) ? mlBody.links : []);
        }
        if (!cancelled && sgRes.ok) {
          const sgBody = (await sgRes.json()) as { groups?: SharedGroupItem[] };
          setSharedGroups(Array.isArray(sgBody.groups) ? sgBody.groups : []);
        }
      } catch {
        // Offline or server unavailable
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const origin =
    Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://chaoshq-hub.cloud.run';

  const handleEnablePush = async () => {
    if (isIOSNotInstalled) {
      onOpenInstallGuide();
      return;
    }
    setPushBusy(true);
    try {
      const idToken = user ? await user.getIdToken() : undefined;
      const res = await enableHeadsUpAlerts(idToken);
      setPushStatus(res.status);
      if (res.status === 'granted') {
        onToast(res.subscribed ? 'Heads-Up server push alerts are live!' : 'Heads-Up phone alerts are on!');
      } else if (res.status === 'denied') {
        onToast('Alerts are blocked in your browser settings.');
      } else {
        onToast('Alerts are not supported in this browser.');
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    const idToken = user ? await user.getIdToken() : undefined;
    const outcome = await sendTestHeadsUpNotification(idToken);
    if (outcome === 'server_push') {
      onToast('Sent a real server Web Push alert to this device!');
    } else if (outcome === 'local') {
      onToast('Sent a test Heads-Up alert!');
    } else {
      onToast('Could not show a test alert right now.');
    }
  };

  const handleCopyInvite = async () => {
    if (!householdInfo) return;
    const url = `${origin}${householdInfo.invitePath}`;
    const outcome = await shareOrCopyText({
      title: `Join ${householdInfo.household.name} on ChaosHQ`,
      text: `Join our family schedule on ChaosHQ: ${url}`,
    });
    if (outcome === 'copied') onToast('Copied family invite link!');
    else if (outcome === 'shared') onToast('Shared family invite link!');
  };

  const handleCreateMagicLink = async () => {
    if (!user || creatingLink) {
      if (!user) onToast('Sign in with Google first to create a Magic Link.');
      return;
    }
    setCreatingLink(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/v1/magic-links', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          label: linkLabel.trim() || 'Family & Caregiver View',
          permission: linkPerm,
          expiresInDays: 30,
        }),
      });
      if (!res.ok) {
        onToast('Could not create share link right now.');
        return;
      }
      const body = (await res.json()) as { link: MagicLinkItem; sharePath: string };
      setMagicLinks((prev) => [body.link, ...prev]);
      const fullUrl = `${origin}${body.sharePath}`;
      const outcome = await shareOrCopyText({
        title: `ChaosHQ — ${body.link.label}`,
        text: `Here is our family schedule (no login needed): ${fullUrl}`,
      });
      onToast(
        outcome === 'shared'
          ? 'Created and shared Magic Link!'
          : 'Created and copied Magic Link!'
      );
    } finally {
      setCreatingLink(false);
    }
  };

  const handleCopyEmail = async () => {
    if (!householdInfo?.emailAddress) return;
    const outcome = await shareOrCopyText({
      title: 'ChaosHQ Inbox Email',
      text: householdInfo.emailAddress,
    });
    if (outcome === 'copied' || outcome === 'shared') {
      onToast(`Copied ${householdInfo.emailAddress}`);
    }
  };

  const handleToggleCoOrganizer = async (group: SharedGroupItem, targetUid: string, promote: boolean) => {
    if (!user || busyGroupAction) return;
    setBusyGroupAction(`${group.token}:${targetUid}`);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/v1/shared-groups/${encodeURIComponent(group.token)}/co-organizer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ targetUid, promote }),
      });
      const body = (await res.json().catch(() => ({}))) as { group?: SharedGroupItem; error?: string };
      if (!res.ok || !body.group) {
        onToast(body.error || 'Could not update co-organizer role.');
        return;
      }
      setSharedGroups((prev) => prev.map((g) => (g.token === group.token ? body.group! : g)));
      onToast(promote ? 'Promoted to Co-Organizer!' : 'Updated to regular member.');
    } finally {
      setBusyGroupAction(null);
    }
  };

  const handleExtendGroup = async (group: SharedGroupItem) => {
    if (!user || busyGroupAction) return;
    setBusyGroupAction(`extend:${group.token}`);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/v1/shared-groups/${encodeURIComponent(group.token)}/extend`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ weeks: 2 }),
      });
      const body = (await res.json().catch(() => ({}))) as { createdCount?: number; error?: string };
      if (!res.ok) {
        onToast(body.error || 'Could not extend this carpool.');
        return;
      }
      onToast(`Extended "${group.label}" by 2 weeks (${body.createdCount || 0} open runs added).`);
    } finally {
      setBusyGroupAction(null);
    }
  };

  const handleLeaveGroup = async (group: SharedGroupItem) => {
    if (!user || busyGroupAction) return;
    setBusyGroupAction(`leave:${group.token}`);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/v1/share/${encodeURIComponent(group.token)}/follow`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) {
        onToast('Could not remove this shared group.');
        return;
      }
      setSharedGroups((prev) => prev.filter((g) => g.token !== group.token));
      onToast(`Removed "${group.label}" from your board.`);
    } finally {
      setBusyGroupAction(null);
    }
  };

  const handleTransferHouseholdOwner = async (targetUid: string, targetName: string) => {
    if (!user || busyGroupAction) return;
    setBusyGroupAction(`hh-transfer:${targetUid}`);
    setConfirmTransferKey(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/v1/household/transfer-owner', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ targetUid }),
      });
      const body = (await res.json().catch(() => ({}))) as Partial<HouseholdInfo> & { error?: string };
      if (!res.ok || !body.household) {
        onToast(body.error || 'Could not transfer household ownership.');
        return;
      }
      setHouseholdInfo((prev) =>
        prev
          ? {
              ...prev,
              household: body.household!,
            }
          : null
      );
      onToast(`Transferred household ownership to ${targetName}.`);
    } finally {
      setBusyGroupAction(null);
    }
  };

  const handleTransferGroupOwner = async (group: SharedGroupItem, targetUid: string, targetName: string) => {
    if (!user || busyGroupAction) return;
    setBusyGroupAction(`sg-transfer:${group.token}:${targetUid}`);
    setConfirmTransferKey(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/v1/shared-groups/${encodeURIComponent(group.token)}/transfer-owner`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ targetUid }),
      });
      const body = (await res.json().catch(() => ({}))) as { group?: SharedGroupItem; error?: string };
      if (!res.ok || !body.group) {
        onToast(body.error || 'Could not transfer group ownership.');
        return;
      }
      setSharedGroups((prev) => prev.map((g) => (g.token === group.token ? body.group! : g)));
      onToast(`Transferred "${group.label}" ownership to ${targetName}. You are now a Co-Organizer.`);
    } finally {
      setBusyGroupAction(null);
    }
  };

  return (
    <View style={styles.section}>
      {/* 1. Heads-Up Phone Alerts (Web Push) */}
      <View style={styles.card}>
        <View style={styles.rowHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <Ionicons name="notifications-outline" size={17} color={COLORS.triage} />
            <Text style={styles.cardTitle}>Phone Alerts (Web Push)</Text>
          </View>
          <View
            style={[
              styles.statusPill,
              pushStatus === 'granted' ? styles.statusGreen : styles.statusNeutral,
            ]}
          >
            <Text
              style={[
                styles.statusText,
                pushStatus === 'granted' && { color: COLORS.sage },
              ]}
            >
              {pushStatus === 'granted'
                ? 'On'
                : pushStatus === 'needs_ios_install'
                ? 'Install first on iPhone'
                : pushStatus === 'denied'
                ? 'Blocked'
                : 'Off'}
            </Text>
          </View>
        </View>
        <Text style={styles.desc}>
          {pushStatus === 'needs_ios_install'
            ? 'On iPhone/iPad, add ChaosHQ to your Home Screen first so Safari unlocks Heads-Up push alerts.'
            : 'Get gentle Heads-Up notices for waiting Inbox updates, neighbor claims, and open helper spots — always silent during Do Not Disturb.'}
        </Text>
        {channels && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
            <View style={[styles.statusPill, channels.push.configured ? styles.statusGreen : styles.statusNeutral]}>
              <Text style={[styles.statusText, channels.push.configured && { color: COLORS.sage }]}>
                Push: {channels.push.configured ? 'Live (Web Push)' : 'Device Local'}
              </Text>
            </View>
            <View style={[styles.statusPill, channels.email.configured ? styles.statusGreen : styles.statusNeutral]}>
              <Text style={[styles.statusText, channels.email.configured && { color: COLORS.sage }]}>
                Email: {channels.email.configured ? 'Direct (Resend)' : 'Email App'}
              </Text>
            </View>
            <View style={[styles.statusPill, styles.statusGreen]}>
              <Text style={[styles.statusText, { color: COLORS.sage }]}>
                SMS: Native Messages
              </Text>
            </View>
          </View>
        )}
        <View style={styles.btnRow}>
          {pushStatus === 'granted' ? (
            <Pressable style={styles.secondaryBtn} onPress={handleTestPush}>
              <Ionicons name="paper-plane-outline" size={14} color={COLORS.inkPrimary} />
              <Text style={styles.secondaryBtnText}>Send Test Alert</Text>
            </Pressable>
          ) : (
            <Pressable
              style={[styles.primaryBtn, pushBusy && { opacity: 0.7 }]}
              onPress={handleEnablePush}
              disabled={pushBusy}
            >
              <Ionicons
                name={pushStatus === 'needs_ios_install' ? 'download-outline' : 'notifications-outline'}
                size={15}
                color="#FFFFFF"
              />
              <Text style={styles.primaryBtnText}>
                {pushStatus === 'needs_ios_install'
                  ? 'Add to Home Screen for Alerts'
                  : pushBusy
                  ? 'Turning on...'
                  : 'Turn on Phone Alerts'}
              </Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* 2. Zero-Login Magic Links */}
      <View style={styles.card}>
        <View style={styles.rowHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <Ionicons name="link-outline" size={17} color={COLORS.sage} />
            <Text style={styles.cardTitle}>Magic Links (No Login Needed)</Text>
          </View>
        </View>
        <Text style={styles.desc}>
          Text a clean, private-safe schedule link to grandparents, sitters, or carpool parents. Private "Busy" work blocks and Don't Forget reminders are always hidden.
        </Text>

        <TextInput
          style={styles.input}
          value={linkLabel}
          onChangeText={setLinkLabel}
          placeholder="Who is this link for? (e.g. Grandma & Carpool)"
          maxLength={60}
        />

        <View style={styles.pillRow}>
          {PERM_OPTIONS.map((p) => (
            <Pressable
              key={p.id}
              style={[styles.pill, linkPerm === p.id && styles.pillActive]}
              onPress={() => setLinkPerm(p.id)}
            >
              <Text style={[styles.pillText, linkPerm === p.id && styles.pillTextActive]}>
                {p.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          style={[styles.sageBtn, creatingLink && { opacity: 0.7 }]}
          onPress={handleCreateMagicLink}
          disabled={creatingLink}
        >
          <Ionicons name="share-outline" size={15} color="#FFFFFF" />
          <Text style={styles.primaryBtnText}>
            {creatingLink ? 'Creating...' : 'Create & Share Magic Link'}
          </Text>
        </Pressable>

        {magicLinks.length > 0 && (
          <View style={{ marginTop: 10, gap: 6 }}>
            {magicLinks.slice(0, 4).map((ml) => {
              const fullUrl = `${origin}/share/${ml.token}`;
              return (
                <View key={ml.token} style={styles.linkItem}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.linkTitle}>{ml.label}</Text>
                    <Text style={styles.linkMeta}>
                      {ml.permission === 'propose_changes'
                        ? 'Pitch in & suggest'
                        : ml.permission === 'claim_logistics'
                        ? 'Can pitch in'
                        : 'View only'}
                    </Text>
                  </View>
                  <Pressable
                    style={styles.miniBtn}
                    onPress={async () => {
                      await shareOrCopyText({ title: ml.label, text: fullUrl });
                      onToast('Copied Magic Link!');
                    }}
                  >
                    <Text style={styles.miniBtnText}>Copy</Text>
                  </Pressable>
                  <Pressable
                    style={styles.miniBtn}
                    onPress={() => Linking.openURL(fullUrl)}
                  >
                    <Text style={styles.miniBtnText}>Open</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* 3. Multi-Member Household & Email-to-Inbox */}
      {user && householdInfo && (
        <View style={styles.card}>
          <View style={styles.rowHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <Ionicons name="people-outline" size={17} color={COLORS.inkPrimary} />
              <Text style={styles.cardTitle}>
                Your Household ({householdInfo.household.members.length}/{householdInfo.maxMembers})
              </Text>
            </View>
          </View>
          <Text style={styles.desc}>
            Invite your partner or family members to share the live board, Who's On It? spots, and Inbox.
          </Text>

          <View style={{ gap: 6 }}>
            {householdInfo.household.members.map((m) => {
              const isHouseholdOwner =
                householdInfo.household.ownerId === user.uid ||
                householdInfo.household.members.some((mem) => mem.uid === user.uid && mem.role === 'owner');
              const canTransfer = isHouseholdOwner && m.uid !== user.uid && m.role !== 'owner';
              const transferKey = `hh:${m.uid}`;
              const confirming = confirmTransferKey === transferKey;
              const displayName = m.name || m.email || 'Member';
              return (
                <View
                  key={m.uid}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}
                >
                  <View style={styles.memberChip}>
                    <Text style={styles.memberText}>
                      {displayName} {m.role === 'owner' ? '· Owner' : '· Member'}
                    </Text>
                  </View>
                  {canTransfer && (
                    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                      {confirming ? (
                        <>
                          <Pressable
                            style={[styles.miniBtn, { backgroundColor: COLORS.triageBg, borderColor: COLORS.triageBorder }]}
                            onPress={() => handleTransferHouseholdOwner(m.uid, displayName)}
                            disabled={busyGroupAction === `hh-transfer:${m.uid}`}
                          >
                            <Text style={[styles.miniBtnText, { color: COLORS.triage }]}>
                              {busyGroupAction === `hh-transfer:${m.uid}` ? 'Transferring...' : 'Confirm Transfer'}
                            </Text>
                          </Pressable>
                          <Pressable style={styles.miniBtn} onPress={() => setConfirmTransferKey(null)}>
                            <Text style={styles.miniBtnText}>Cancel</Text>
                          </Pressable>
                        </>
                      ) : (
                        <Pressable
                          style={styles.miniBtn}
                          onPress={() => setConfirmTransferKey(transferKey)}
                          disabled={Boolean(busyGroupAction)}
                        >
                          <Text style={styles.miniBtnText}>Make Owner</Text>
                        </Pressable>
                      )}
                    </View>
                  )}
                </View>
              );
            })}
          </View>

          <View style={styles.btnRow}>
            <Pressable style={styles.secondaryBtn} onPress={handleCopyInvite}>
              <Ionicons name="person-add-outline" size={14} color={COLORS.inkPrimary} />
              <Text style={styles.secondaryBtnText}>Share Family Invite Link</Text>
            </Pressable>
          </View>

          <View style={styles.divider} />

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="mail-outline" size={16} color={COLORS.slate} />
            <Text style={styles.cardTitle}>Email-to-Inbox Address</Text>
          </View>
          <Text style={styles.desc}>
            Forward school newsletters or team schedules to this private address — they'll land in your Inbox to confirm.
          </Text>
          <View style={styles.emailBox}>
            <Text style={styles.emailText} selectable>
              {householdInfo.emailAddress}
            </Text>
            <Pressable style={styles.miniBtn} onPress={handleCopyEmail}>
              <Text style={styles.miniBtnText}>Copy</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* 5. Shared Carpools & Co-Organizers */}
      {user && sharedGroups.length > 0 && (
        <View style={styles.card}>
          <View style={styles.rowHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <Ionicons name="car-outline" size={17} color={COLORS.sage} />
              <Text style={styles.cardTitle}>Shared Carpools & Co-Organizers</Text>
            </View>
          </View>
          <Text style={styles.desc}>
            Carpools you host or follow. Promote a neighbor to Co-Organizer or transfer ownership — everyone's private family calendar stays separate.
          </Text>
          {sharedGroups.map((group) => {
            const isAdmin = group.ownerId === user.uid || (group.adminUids || []).includes(user.uid);
            const isOwner = group.ownerId === user.uid;
            return (
              <View key={group.token} style={[styles.linkItem, { flexDirection: 'column', alignItems: 'stretch', gap: 8 }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.linkTitle}>{group.label}</Text>
                    <Text style={styles.linkMeta}>
                      {isOwner ? 'You are Organizer' : isAdmin ? 'You are Co-Organizer' : 'Following on your board'} · {group.members.length} {group.members.length === 1 ? 'parent' : 'parents'}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {isAdmin && (
                      <Pressable
                        style={[styles.miniBtn, { backgroundColor: COLORS.sageBg, borderColor: COLORS.sageBorder }]}
                        onPress={() => handleExtendGroup(group)}
                        disabled={busyGroupAction === `extend:${group.token}`}
                      >
                        <Text style={[styles.miniBtnText, { color: COLORS.sage }]}>
                          {busyGroupAction === `extend:${group.token}` ? 'Extending...' : '+ Extend 2 Wks'}
                        </Text>
                      </Pressable>
                    )}
                    {!isOwner && (
                      <Pressable
                        style={styles.miniBtn}
                        onPress={() => handleLeaveGroup(group)}
                        disabled={busyGroupAction === `leave:${group.token}`}
                      >
                        <Text style={styles.miniBtnText}>Leave</Text>
                      </Pressable>
                    )}
                  </View>
                </View>

                <View style={{ gap: 6 }}>
                  {group.members.map((m) => {
                    const roleLabel =
                      m.role === 'organizer'
                        ? 'Organizer'
                        : m.role === 'co_organizer'
                        ? 'Co-Organizer'
                        : 'Member';
                    const canPromote = isAdmin && m.uid !== group.ownerId && m.uid !== user.uid;
                    const canTransferGroup = isOwner && m.uid !== group.ownerId && m.uid !== user.uid;
                    const isCoOrg = m.role === 'co_organizer';
                    const transferKey = `sg:${group.token}:${m.uid}`;
                    const confirming = confirmTransferKey === transferKey;
                    const displayName = m.name || m.email || 'Parent';
                    return (
                      <View
                        key={m.uid}
                        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}
                      >
                        <Text style={{ fontSize: 12, color: COLORS.inkPrimary, fontWeight: '600' }}>
                          {displayName} · <Text style={{ color: COLORS.inkMuted }}>{roleLabel}</Text>
                        </Text>
                        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                          {canPromote && !confirming && (
                            <Pressable
                              style={styles.miniBtn}
                              onPress={() => handleToggleCoOrganizer(group, m.uid, !isCoOrg)}
                              disabled={busyGroupAction === `${group.token}:${m.uid}`}
                            >
                              <Text style={styles.miniBtnText}>
                                {isCoOrg ? 'Remove Co-Organizer' : 'Make Co-Organizer'}
                              </Text>
                            </Pressable>
                          )}
                          {canTransferGroup && (
                            confirming ? (
                              <>
                                <Pressable
                                  style={[styles.miniBtn, { backgroundColor: COLORS.triageBg, borderColor: COLORS.triageBorder }]}
                                  onPress={() => handleTransferGroupOwner(group, m.uid, displayName)}
                                  disabled={busyGroupAction === `sg-transfer:${group.token}:${m.uid}`}
                                >
                                  <Text style={[styles.miniBtnText, { color: COLORS.triage }]}>
                                    {busyGroupAction === `sg-transfer:${group.token}:${m.uid}` ? 'Transferring...' : 'Confirm Transfer'}
                                  </Text>
                                </Pressable>
                                <Pressable style={styles.miniBtn} onPress={() => setConfirmTransferKey(null)}>
                                  <Text style={styles.miniBtnText}>Cancel</Text>
                                </Pressable>
                              </>
                            ) : (
                              <Pressable
                                style={styles.miniBtn}
                                onPress={() => setConfirmTransferKey(transferKey)}
                                disabled={Boolean(busyGroupAction)}
                              >
                                <Text style={styles.miniBtnText}>Transfer Owner</Text>
                              </Pressable>
                            )
                          )}
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  section: { gap: 14 },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 14,
    padding: 16,
    gap: 8,
  },
  rowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: COLORS.inkPrimary },
  desc: { fontSize: 13, color: COLORS.inkSecondary, lineHeight: 19 },
  statusPill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  statusGreen: { backgroundColor: COLORS.sageBg, borderColor: COLORS.sageBorder },
  statusNeutral: { backgroundColor: COLORS.subtle, borderColor: COLORS.borderSubtle },
  statusText: { fontSize: 11, fontWeight: '700', color: COLORS.inkSecondary },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.inkPrimary,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 9,
  },
  sageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.sage,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 9,
    marginTop: 4,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
  },
  secondaryBtnText: { color: COLORS.inkPrimary, fontSize: 13, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.canvas,
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 13,
    color: COLORS.inkPrimary,
  },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  pillActive: { backgroundColor: COLORS.inkPrimary, borderColor: COLORS.inkPrimary },
  pillText: { fontSize: 12, fontWeight: '600', color: COLORS.inkSecondary },
  pillTextActive: { color: '#FFFFFF' },
  linkItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 10,
    padding: 10,
  },
  linkTitle: { fontSize: 13, fontWeight: '700', color: COLORS.inkPrimary },
  linkMeta: { fontSize: 11, color: COLORS.inkMuted, marginTop: 1 },
  miniBtn: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
  },
  miniBtnText: { fontSize: 12, fontWeight: '600', color: COLORS.inkPrimary },
  memberList: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  memberChip: {
    backgroundColor: COLORS.subtle,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  memberText: { fontSize: 12, fontWeight: '600', color: COLORS.inkPrimary },
  divider: { height: 1, backgroundColor: COLORS.borderSubtle, marginVertical: 6 },
  emailBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  emailText: { flex: 1, fontSize: 12, fontWeight: '600', color: COLORS.inkPrimary },
});
