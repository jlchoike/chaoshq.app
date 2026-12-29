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
import { COLORS } from '../theme';
import {
  generatePlaybookPlan,
  PLAYBOOK_TEMPLATES,
  type GeneratedPlaybookPlan,
  type PlaybookTemplate,
} from '../services/playbooks';
import { shareOrCopyText } from '../utils/pwa';

interface PlaybookModalProps {
  visible: boolean;
  defaultStartDate: string;
  showGuide: boolean;
  onDismissGuide: () => void;
  onClose: () => void;
  onLaunchPlaybook: (
    plan: GeneratedPlaybookPlan,
    createScopedLink: boolean
  ) => Promise<{ sharePath?: string } | null>;
}

/**
 * 2-step Family Playbooks gallery & wizard:
 * Step 1: Pick from 8 pre-defined workflows (School Carpool, Sports Season, etc.)
 * Step 2: Customize title, location, start date, weeks & notes, then launch all
 *         events + pre-attached "Who's On It?" pills + an optional Playbook-only
 *         scoped Magic Link ready to text to neighbors or caregivers.
 */
export const PlaybookModal: React.FC<PlaybookModalProps> = ({
  visible,
  defaultStartDate,
  showGuide,
  onDismissGuide,
  onClose,
  onLaunchPlaybook,
}) => {
  const [selected, setSelected] = useState<PlaybookTemplate | null>(null);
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
  const [launching, setLaunching] = useState(false);
  const [createdShareUrl, setCreatedShareUrl] = useState<string | null>(null);

  const parseRiderNames = (raw: string): string[] =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  useEffect(() => {
    if (visible) {
      setStartDate(defaultStartDate);
      setCreatedShareUrl(null);
    }
  }, [visible, defaultStartDate]);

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
      const plan = generatePlaybookPlan(selected.id, {
        title,
        location,
        startDate,
        weeks: Number(weeks) || selected.defaultWeeks,
        note,
        morningTime,
        afternoonTime,
        morningRiders: parseRiderNames(morningRidersText),
        afternoonRiders: parseRiderNames(afternoonRidersText),
      });
      const res = await onLaunchPlaybook(plan, createScopedLink);
      if (res?.sharePath) {
        const origin =
          Platform.OS === 'web' && typeof window !== 'undefined'
            ? window.location.origin
            : 'https://chaoshq-hub.cloud.run';
        setCreatedShareUrl(`${origin}${res.sharePath}`);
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
    await shareOrCopyText({
      title: `ChaosHQ — ${title || selected.defaultTitle}`,
      text: `Join our ${title || selected.defaultTitle} schedule (no login needed, shows only these runs): ${createdShareUrl}`,
    });
  };

  const resetAndClose = () => {
    setSelected(null);
    setCreatedShareUrl(null);
    onClose();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={resetAndClose}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessible aria-modal={true} role="dialog">
          <View style={styles.headerRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              {selected && !createdShareUrl && (
                <Pressable onPress={() => setSelected(null)} style={styles.backBtn}>
                  <Ionicons name="arrow-back" size={18} color={COLORS.inkPrimary} />
                </Pressable>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.kicker}>Family Playbooks</Text>
                <Text style={styles.title}>
                  {createdShareUrl
                    ? `${title || selected?.name} is ready!`
                    : selected
                    ? `Set up ${selected.name}`
                    : 'Start a pre-built workflow'}
                </Text>
              </View>
            </View>
            <Pressable onPress={resetAndClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={COLORS.inkSecondary} />
            </Pressable>
          </View>

          {createdShareUrl ? (
            <View style={{ gap: 12, marginTop: 6 }}>
              <Text style={styles.subtitle}>
                Your runs and Who's On It? spots are on the calendar. Text this private-safe Magic Link to {selected?.shareAudience.toLowerCase()} — they'll only see this playbook (never the rest of your family calendar).
              </Text>
              <View style={styles.urlBox}>
                <Text style={styles.urlText} selectable>
                  {createdShareUrl}
                </Text>
              </View>
              <View style={styles.footerRow}>
                <Pressable style={styles.secondaryBtn} onPress={resetAndClose}>
                  <Text style={styles.secondaryBtnText}>Done</Text>
                </Pressable>
                <Pressable style={styles.sageBtn} onPress={handleShareCreatedLink}>
                  <Ionicons name="share-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>Text / Copy Link</Text>
                </Pressable>
              </View>
            </View>
          ) : !selected ? (
            <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={styles.grid}>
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
                      <Text style={{ fontWeight: '700' }}>1. Pick a routine</Text> (Carpool, Sports, Sitter, Meal Train)
                    </Text>
                    <Text style={styles.guideStepText}>
                      <Text style={{ fontWeight: '700' }}>2. Auto-build runs</Text> with Who's On It? spots ready to claim
                    </Text>
                    <Text style={styles.guideStepText}>
                      <Text style={{ fontWeight: '700' }}>3. Text 1 private link</Text> — neighbors & sitters see ONLY that playbook (no login!)
                    </Text>
                  </View>
                </View>
              )}
              <Text style={styles.subtitle}>
                Pick a routine below to generate recurring plans, Who's On It? helper spots, and a scoped Magic Link in one tap.
              </Text>
              {PLAYBOOK_TEMPLATES.map((tpl) => (
                <Pressable
                  key={tpl.id}
                  style={styles.tplCard}
                  onPress={() => chooseTemplate(tpl)}
                >
                  <View style={styles.tplIcon}>
                    <Ionicons
                      name={tpl.icon as keyof typeof Ionicons.glyphMap}
                      size={18}
                      color={COLORS.triage}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.tplName}>{tpl.name}</Text>
                    <Text style={styles.tplTagline}>{tpl.tagline}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={COLORS.inkMuted} />
                </Pressable>
              ))}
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

              <View style={styles.toggleBox}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.toggleTitle}>Create scoped Magic Link</Text>
                  <Text style={styles.toggleSub}>
                    Only shows this playbook to {selected.shareAudience.toLowerCase()} — hides all other family plans.
                  </Text>
                </View>
                <Switch value={createScopedLink} onValueChange={setCreateScopedLink} />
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
    backgroundColor: 'rgba(28,25,23,0.52)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 540,
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 20,
    gap: 10,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  backBtn: { padding: 4 },
  closeBtn: { padding: 4 },
  kicker: { fontSize: 11, fontWeight: '700', color: COLORS.triage, textTransform: 'uppercase', letterSpacing: 0.5 },
  title: { fontSize: 20, fontWeight: '700', color: COLORS.inkPrimary, letterSpacing: -0.3 },
  subtitle: { fontSize: 13, color: COLORS.inkSecondary, lineHeight: 19 },
  grid: { gap: 8, paddingBottom: 8 },
  tplCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 12,
    padding: 11,
  },
  tplIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: COLORS.triageBg,
    borderWidth: 1,
    borderColor: COLORS.triageBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tplName: { fontSize: 14, fontWeight: '700', color: COLORS.inkPrimary },
  tplTagline: { fontSize: 12, color: COLORS.inkSecondary, marginTop: 2, lineHeight: 17 },
  label: { fontSize: 12, fontWeight: '600', color: COLORS.inkSecondary },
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
    backgroundColor: COLORS.inkPrimary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 9,
  },
  sageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.sage,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 9,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 9,
  },
  secondaryBtnText: { color: COLORS.inkPrimary, fontSize: 13, fontWeight: '600' },
  guideBox: {
    backgroundColor: COLORS.slateBg,
    borderWidth: 1,
    borderColor: COLORS.slateBorder,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  guideHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  guideTitle: { fontSize: 13, fontWeight: '700', color: COLORS.inkPrimary },
  guideDismiss: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.slateBorder,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  guideDismissText: { fontSize: 11, fontWeight: '700', color: COLORS.slate },
  guideStepsRow: { gap: 4 },
  guideStepText: { fontSize: 12, color: COLORS.inkSecondary, lineHeight: 17 },
});
