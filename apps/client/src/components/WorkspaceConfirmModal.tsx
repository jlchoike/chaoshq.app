import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';

export interface WorkspaceMutationRequest {
  actionLabel: string;
  targetTitle: string;
  affectedCount: number;
  detail: string;
  onConfirm: () => Promise<void>;
}

interface WorkspaceConfirmModalProps {
  request: WorkspaceMutationRequest | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Explicit user confirmation dialog required before any mutating Google
 * Calendar or Google Tasks API call (events.insert, tasks.insert, etc.).
 */
export const WorkspaceConfirmModal: React.FC<WorkspaceConfirmModalProps> = ({
  request,
  busy,
  onCancel,
  onConfirm,
}) => {
  if (!request) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityRole="alert" accessible aria-modal={true} role="dialog">
          <View style={styles.header}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="calendar-outline" size={18} color={COLORS.triage} />
              <Text style={styles.title}>Confirm Google Workspace Write</Text>
            </View>
            <Pressable onPress={onCancel} disabled={busy}>
              <Ionicons name="close" size={20} color={COLORS.inkSecondary} />
            </Pressable>
          </View>

          <View style={styles.summaryBox}>
            <Text style={styles.row}>
              <Text style={styles.label}>Action: </Text>
              {request.actionLabel}
            </Text>
            <Text style={styles.row}>
              <Text style={styles.label}>Target: </Text>
              {request.targetTitle}
            </Text>
            <Text style={styles.row}>
              <Text style={styles.label}>Affected items: </Text>
              {request.affectedCount}
            </Text>
          </View>

          <Text style={styles.detail}>{request.detail}</Text>

          <View style={styles.footer}>
            <Pressable style={styles.secondaryBtn} onPress={onCancel} disabled={busy}>
              <Text style={styles.secondaryText}>Cancel</Text>
            </Pressable>
            <Pressable style={[styles.primaryBtn, busy && { opacity: 0.7 }]} onPress={onConfirm} disabled={busy}>
              <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
              <Text style={styles.primaryText}>{busy ? 'Syncing...' : 'Confirm'}</Text>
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
    backgroundColor: 'rgba(28,25,23,0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 20,
    gap: 12,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 16, fontWeight: '700', color: COLORS.inkPrimary },
  summaryBox: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 10,
    padding: 12,
    gap: 5,
  },
  row: { fontSize: 13, color: COLORS.inkPrimary },
  label: { fontWeight: '700', color: COLORS.inkSecondary },
  detail: { fontSize: 13, color: COLORS.inkSecondary, lineHeight: 19 },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.inkPrimary,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
  },
  primaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
  },
  secondaryText: { color: COLORS.inkPrimary, fontSize: 13, fontWeight: '600' },
});
