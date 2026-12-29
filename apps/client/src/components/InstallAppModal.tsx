import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import { getInstallInstructions, type InstallMode } from '../services/pwaInstall';

interface InstallAppModalProps {
  visible: boolean;
  mode: InstallMode;
  installing: boolean;
  onTriggerNativeInstall: () => void;
  onClose: () => void;
}

/**
 * Guided install modal that either triggers the 1-tap browser install prompt
 * (Android Chrome / Desktop Chrome & Edge) or walks iOS Safari / desktop users
 * through adding ChaosHQ to their home screen in 3 quick steps.
 */
export const InstallAppModal: React.FC<InstallAppModalProps> = ({
  visible,
  mode,
  installing,
  onTriggerNativeInstall,
  onClose,
}) => {
  if (!visible) return null;
  const info = getInstallInstructions(mode);
  const canPromptNatively = mode === 'native_prompt';

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessible aria-modal={true} role="dialog">
          <View style={styles.topRow}>
            <View style={styles.appIconPreview}>
              <Text style={styles.appIconText}>C</Text>
              <View style={styles.appIconDot} />
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn} accessibilityLabel="Close install guide">
              <Ionicons name="close" size={20} color={COLORS.inkSecondary} />
            </Pressable>
          </View>

          <Text style={styles.kicker}>Install ChaosHQ</Text>
          <Text style={styles.title}>{info.headline}</Text>
          <Text style={styles.subtitle}>{info.subtitle}</Text>

          <View style={styles.stepsBox}>
            {info.steps.map((step, idx) => (
              <View key={step.text} style={styles.stepRow}>
                <View style={styles.stepBadge}>
                  {canPromptNatively ? (
                    <Ionicons
                      name={step.icon as keyof typeof Ionicons.glyphMap}
                      size={15}
                      color={COLORS.sage}
                    />
                  ) : (
                    <Text style={styles.stepNum}>{idx + 1}</Text>
                  )}
                </View>
                <Text style={styles.stepText}>{step.text}</Text>
              </View>
            ))}
          </View>

          <View style={styles.footer}>
            <Pressable style={styles.secondaryBtn} onPress={onClose}>
              <Text style={styles.secondaryText}>Maybe later</Text>
            </Pressable>

            {canPromptNatively ? (
              <Pressable
                style={[styles.primaryBtn, installing && { opacity: 0.7 }]}
                onPress={onTriggerNativeInstall}
                disabled={installing}
              >
                <Ionicons name="download-outline" size={16} color="#FFFFFF" />
                <Text style={styles.primaryText}>
                  {installing ? 'Opening prompt...' : info.ctaLabel}
                </Text>
              </Pressable>
            ) : (
              <Pressable style={styles.primaryBtn} onPress={onClose}>
                <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
                <Text style={styles.primaryText}>{info.ctaLabel}</Text>
              </Pressable>
            )}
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
    maxWidth: 440,
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 22,
    gap: 10,
  },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  appIconPreview: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: COLORS.inkPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  appIconText: { color: COLORS.canvas, fontSize: 22, fontWeight: '700' },
  appIconDot: {
    position: 'absolute',
    top: 9,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: COLORS.triage,
  },
  closeBtn: { padding: 4 },
  kicker: { fontSize: 11, fontWeight: '700', color: COLORS.sage, textTransform: 'uppercase', letterSpacing: 0.5 },
  title: { fontSize: 21, fontWeight: '700', color: COLORS.inkPrimary, letterSpacing: -0.3 },
  subtitle: { fontSize: 14, color: COLORS.inkSecondary, lineHeight: 20 },
  stepsBox: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 12,
    padding: 12,
    gap: 10,
    marginTop: 4,
  },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  stepBadge: {
    width: 26,
    height: 26,
    borderRadius: 999,
    backgroundColor: COLORS.sageBg,
    borderWidth: 1,
    borderColor: COLORS.sageBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNum: { fontSize: 12, fontWeight: '700', color: COLORS.sage },
  stepText: { flex: 1, fontSize: 13, color: COLORS.inkPrimary, lineHeight: 19, marginTop: 2 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, gap: 10 },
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
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 9,
  },
  secondaryText: { color: COLORS.inkPrimary, fontSize: 13, fontWeight: '600' },
});
