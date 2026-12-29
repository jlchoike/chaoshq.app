import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import { BrandAccentBar, BrandLogo } from './BrandLogo';
import { getWelcomeSteps } from '../services/guideEngine';

interface WelcomeTourModalProps {
  visible: boolean;
  isSignedIn: boolean;
  stepIndex: number;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
}

/**
 * Guided walkthrough tailored to the current interaction mode:
 * - Preview (not signed in): walks through the sample family week & Magic Link demo
 * - Signed in: focuses on setting up the user's real family calendar & Playbooks
 */
export const WelcomeTourModal: React.FC<WelcomeTourModalProps> = ({
  visible,
  isSignedIn,
  stepIndex,
  onNext,
  onBack,
  onSkip,
}) => {
  if (!visible) return null;
  const steps = getWelcomeSteps(isSignedIn ? 'signed_in' : 'preview');
  const step = steps[stepIndex] || steps[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onSkip}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessible aria-modal={true} role="dialog">
          <BrandAccentBar height={3} />
          <View style={styles.topRow}>
            {isFirst ? (
              <BrandLogo variant="lockup" size="sm" />
            ) : (
              <View style={styles.iconCircle}>
                <Ionicons
                  name={step.icon as keyof typeof Ionicons.glyphMap}
                  size={22}
                  color={COLORS.triage}
                />
              </View>
            )}
            <Pressable onPress={onSkip} style={styles.skipBtn}>
              <Text style={styles.skipText}>Skip tour</Text>
            </Pressable>
          </View>

          <Text style={styles.stepCounter}>
            {isSignedIn ? 'Family Hub Guide' : 'Sample Week Walkthrough'} · {stepIndex + 1} of {steps.length}
          </Text>
          <Text style={styles.title}>{step.title}</Text>
          <Text style={styles.body}>{step.body}</Text>

          <View style={styles.highlightBox}>
            <Ionicons name="bulb-outline" size={16} color={COLORS.amber} style={{ marginTop: 1 }} />
            <Text style={styles.highlightText}>{step.highlight}</Text>
          </View>

          <View style={styles.dotsRow}>
            {steps.map((s, idx) => (
              <View
                key={s.id}
                style={[styles.dot, idx === stepIndex && styles.dotActive]}
              />
            ))}
          </View>

          <View style={styles.footer}>
            {!isFirst ? (
              <Pressable style={styles.secondaryBtn} onPress={onBack}>
                <Ionicons name="arrow-back" size={15} color={COLORS.inkPrimary} />
                <Text style={styles.secondaryText}>Back</Text>
              </Pressable>
            ) : (
              <View />
            )}

            <Pressable style={styles.primaryBtn} onPress={onNext}>
              <Text style={styles.primaryText}>{isLast ? "Let's Go" : 'Next'}</Text>
              <Ionicons
                name={isLast ? 'checkmark-circle-outline' : 'arrow-forward'}
                size={15}
                color="#FFFFFF"
              />
            </Pressable>
          </View>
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
    maxWidth: 460,
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 22,
    gap: 10,
  },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: COLORS.triageBg,
    borderWidth: 1,
    borderColor: COLORS.triageBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipBtn: { paddingVertical: 4, paddingHorizontal: 8 },
  skipText: { fontSize: 13, fontWeight: '600', color: COLORS.inkMuted },
  stepCounter: { fontSize: 11, fontWeight: '700', color: COLORS.triage, textTransform: 'uppercase', letterSpacing: 0.5 },
  title: { fontSize: 22, fontWeight: '700', color: COLORS.inkPrimary, letterSpacing: -0.4 },
  body: { fontSize: 14, color: COLORS.inkSecondary, lineHeight: 21 },
  highlightBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: COLORS.amberBg,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    borderRadius: 10,
    padding: 11,
    marginTop: 4,
  },
  highlightText: { flex: 1, fontSize: 13, color: '#92400E', lineHeight: 19 },
  dotsRow: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 6 },
  dot: { width: 7, height: 7, borderRadius: 999, backgroundColor: COLORS.borderStrong },
  dotActive: { width: 20, backgroundColor: COLORS.inkPrimary },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.inkPrimary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 9,
  },
  primaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 9,
  },
  secondaryText: { color: COLORS.inkPrimary, fontSize: 13, fontWeight: '600' },
});
