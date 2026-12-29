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
 * 4) Private Email-to-Inbox address (inbox+<alias>@chaoshq.app)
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
  const [linkLabel, setLinkLabel] = useState('Grandma & Carpool');
  const [linkPerm, setLinkPerm] = useState<MagicLinkItem['permission']>('claim_logistics');
  const [creatingLink, setCreatingLink] = useState(false);

  useEffect(() => {
    setPushStatus(getPushNotificationStatus(isIOSNotInstalled));
  }, [isIOSNotInstalled]);

  useEffect(() => {
    if (!user) {
      setHouseholdInfo(null);
      setMagicLinks([]);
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
        const [hRes, mlRes] = await Promise.all([
          fetch(`/v1/household?${qs.toString()}`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch('/v1/magic-links', {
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
        onToast('Heads-Up phone alerts are on!');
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
    const ok = await sendTestHeadsUpNotification();
    onToast(ok ? 'Sent a test Heads-Up alert!' : 'Could not show a test alert right now.');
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
            : 'Get gentle Heads-Up notices for waiting Inbox updates and open helper spots — always silent during Do Not Disturb.'}
        </Text>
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

          <View style={styles.memberList}>
            {householdInfo.household.members.map((m) => (
              <View key={m.uid} style={styles.memberChip}>
                <Text style={styles.memberText}>
                  {m.name || m.email || 'Member'} {m.role === 'owner' ? '· Admin' : ''}
                </Text>
              </View>
            ))}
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
