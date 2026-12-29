import React, { useEffect, useState } from 'react';
import {
  Linking,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { getStandaloneUrl, isEmbeddedPreview } from './src/firebase';
import { useHousehold } from './src/hooks/useHousehold';
import { initGoogleAuth } from './src/services/googleAuth';
import { COLORS } from './src/theme';
import type { NavTab } from './src/types';
import { formatDateISO } from './src/utils/schedule';
import { WorkspaceConfirmModal } from './src/components/WorkspaceConfirmModal';
import { BoardScreen } from './src/screens/BoardScreen';
import { TriageScreen } from './src/screens/TriageScreen';
import { PaperBridgeScreen } from './src/screens/PaperBridgeScreen';
import { RemindersScreen } from './src/screens/RemindersScreen';

export default function App() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 860;

  const [activeTab, setActiveTab] = useState<NavTab>('day');
  const [selectedDate, setSelectedDate] = useState<string>(() => formatDateISO(new Date()));
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3400);
  };

  const household = useHousehold(selectedDate, showToast, () => setActiveTab('triage'));

  // Inject Paper Bridge @media print CSS and Google Identity Services (GSI) script on Web
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.title = 'ChaosHQ — Household Triage, Schedule & Paper Bridge';
    const styleEl = document.createElement('style');
    styleEl.id = 'chaoshq-print-css';
    styleEl.textContent = `
      @media print {
        body { background: #ffffff !important; }
        #top-header, #mobile-nav, #preview-banner, #auth-alert, #workspace-alert, #paper-no-print-header, #paper-no-print-intake, #toast-bar {
          display: none !important;
        }
      }
    `;
    document.head.appendChild(styleEl);

    let scriptEl = document.getElementById('google-gsi-client') as HTMLScriptElement | null;
    if (!scriptEl) {
      scriptEl = document.createElement('script');
      scriptEl.id = 'google-gsi-client';
      scriptEl.src = 'https://accounts.google.com/gsi/client';
      scriptEl.async = true;
      scriptEl.defer = true;
      scriptEl.onload = () => initGoogleAuth();
      document.head.appendChild(scriptEl);
    } else {
      initGoogleAuth();
    }

    return () => styleEl.remove();
  }, []);

  const pendingTriageCount = household.triageDiffs.filter((d) => d.status === 'pending').length;
  const embedded = isEmbeddedPreview();

  const navItems: { id: NavTab; label: string; icon: keyof typeof Ionicons.glyphMap; badge?: number }[] = [
    { id: 'day', label: 'Day', icon: 'today-outline' },
    { id: 'week', label: 'Week', icon: 'calendar-outline' },
    { id: 'month', label: 'Month', icon: 'grid-outline' },
    { id: 'triage', label: 'Triage', icon: 'shield-outline', badge: pendingTriageCount },
    { id: 'paper', label: 'Paper', icon: 'document-text-outline' },
    { id: 'reminders', label: 'Alerts', icon: 'notifications-outline' },
  ];

  const openStandalone = () => {
    const url = getStandaloneUrl();
    if (url) Linking.openURL(url);
  };

  return (
    <SafeAreaView style={styles.shell}>
      <StatusBar style="dark" />

      <View style={styles.topHeader} nativeID="top-header">
        <View style={styles.headerInner}>
          <View style={styles.brandLockup}>
            <View style={styles.brandMark}>
              <Text style={styles.brandMarkText}>C</Text>
            </View>
            <View>
              <Text style={styles.brandTitle}>ChaosHQ</Text>
              {isDesktop && <Text style={styles.brandTag}>Household Triage & Paper Bridge</Text>}
            </View>
          </View>

          {isDesktop && (
            <View style={styles.desktopNav}>
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <Pressable
                    key={item.id}
                    style={[styles.navPill, active && styles.navPillActive]}
                    onPress={() => setActiveTab(item.id)}
                  >
                    <Ionicons
                      name={item.icon}
                      size={15}
                      color={active ? COLORS.inkPrimary : COLORS.inkSecondary}
                    />
                    <Text style={[styles.navPillText, active && styles.navPillTextActive]}>
                      {item.label}
                    </Text>
                    {item.badge ? (
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>{item.badge}</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          )}

          {household.user ? (
            <Pressable style={styles.secondaryBtn} onPress={household.signOut}>
              <Ionicons name="log-out-outline" size={15} color={COLORS.inkPrimary} />
              <Text style={styles.secondaryBtnText}>Sign out</Text>
            </Pressable>
          ) : (
            <Pressable style={styles.primaryBtn} onPress={household.signIn}>
              <Ionicons name="log-in-outline" size={15} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Sign in with Google</Text>
            </Pressable>
          )}
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.mainContainer, !isDesktop && { paddingBottom: 92 }]}
      >
        {(household.authError || household.needsExternalBrowser) && (
          <View style={styles.alertBanner} nativeID="auth-alert" role="alert">
            <Text style={styles.alertText}>
              {household.authError || 'Open ChaosHQ in a standalone browser window to complete Google Sign-In.'}
            </Text>
            <Pressable style={styles.triageBtn} onPress={openStandalone}>
              <Ionicons name="open-outline" size={14} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Open in Browser to Sign In</Text>
            </Pressable>
          </View>
        )}

        {household.workspaceError && (
          <View style={styles.alertBanner} nativeID="workspace-alert" role="alert">
            <Text style={styles.alertText}>{household.workspaceError}</Text>
            <Pressable style={styles.secondaryBtn} onPress={household.dismissWorkspaceError}>
              <Text style={styles.secondaryBtnText}>Dismiss</Text>
            </Pressable>
          </View>
        )}

        {household.authReady && !household.user && (
          <View style={styles.previewBanner} nativeID="preview-banner">
            <Text style={styles.previewText}>
              <Text style={{ fontWeight: '700' }}>Interactive Preview Mode</Text> — Explore the Day board, Triage Firewall, and Paper Bridge. Sign in with Google when you save or approve your first item.
            </Text>
            {embedded ? (
              <Pressable style={styles.primaryBtn} onPress={openStandalone}>
                <Ionicons name="open-outline" size={14} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>Open in Browser to Sign In</Text>
              </Pressable>
            ) : (
              <Pressable style={styles.primaryBtn} onPress={household.signIn}>
                <Ionicons name="log-in-outline" size={14} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>Sign in with Google</Text>
              </Pressable>
            )}
          </View>
        )}

        {household.authReady && household.user && household.events.length === 0 && household.triageDiffs.length === 0 && (
          <View style={styles.previewBanner} nativeID="preview-banner">
            <Text style={styles.previewText}>
              <Text style={{ fontWeight: '700' }}>Welcome, {household.user.displayName?.split(' ')[0] || 'there'}!</Text> Your household board is empty. Start fresh or load a sample week to test Triage & Paper Bridge.
            </Text>
            <Pressable style={styles.secondaryBtn} onPress={household.seedSampleWeek}>
              <Ionicons name="sparkles-outline" size={14} color={COLORS.inkPrimary} />
              <Text style={styles.secondaryBtnText}>Load Sample Week</Text>
            </Pressable>
          </View>
        )}

        {(activeTab === 'day' || activeTab === 'week' || activeTab === 'month') && (
          <BoardScreen
            mode={activeTab}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            onSwitchMode={setActiveTab}
            events={household.events}
            tasks={household.tasks}
            onCreateEvent={household.createEvent}
            onDeleteEvent={household.deleteEvent}
            onToggleChip={household.toggleChip}
            onAddChip={household.addChip}
            onCreateTask={household.createTask}
            onToggleTask={household.toggleTask}
            onDeleteTask={household.deleteTask}
            onClearAllTasks={household.clearAllTasks}
            onPushEventToCalendar={household.requestPushEventToCalendar}
            onPushTaskToGoogleTasks={household.requestPushTaskToGoogleTasks}
            onToast={showToast}
          />
        )}

        {activeTab === 'triage' && (
          <TriageScreen
            diffs={household.triageDiffs}
            events={household.events}
            workspaceAuthorized={household.workspaceAuthorized}
            workspaceBusy={household.workspaceBusy}
            onAuthorizeWorkspace={household.authorizeWorkspace}
            onPullGoogleCalendar={household.pullFromGoogleCalendar}
            onPullGoogleTasks={household.pullFromGoogleTasks}
            onIngestRaw={household.ingestRaw}
            onResolveDiff={household.resolveDiff}
          />
        )}

        {activeTab === 'paper' && (
          <PaperBridgeScreen
            selectedDate={selectedDate}
            events={household.events}
            onIngestPaperNote={household.ingestRaw}
          />
        )}

        {activeTab === 'reminders' && (
          <RemindersScreen
            prefs={household.reminderPrefs}
            events={household.events}
            triageDiffs={household.triageDiffs}
            onSavePrefs={household.saveReminderPrefs}
            onDeepLink={(mode, dateISO) => {
              setSelectedDate(dateISO);
              setActiveTab(mode);
            }}
          />
        )}
      </ScrollView>

      <WorkspaceConfirmModal
        request={household.pendingMutation}
        busy={household.workspaceBusy}
        onCancel={household.cancelWorkspaceMutation}
        onConfirm={household.confirmWorkspaceMutation}
      />

      {!isDesktop && (
        <View style={styles.mobileNav} nativeID="mobile-nav">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <Pressable key={item.id} style={styles.mobileNavBtn} onPress={() => setActiveTab(item.id)}>
                <View style={{ position: 'relative' }}>
                  <Ionicons name={item.icon} size={20} color={active ? COLORS.inkPrimary : COLORS.inkMuted} />
                  {item.badge ? (
                    <View style={styles.mobileBadge}>
                      <Text style={styles.mobileBadgeText}>{item.badge}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[styles.mobileNavLabel, active && styles.mobileNavLabelActive]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {toast && (
        <View style={styles.toast} nativeID="toast-bar">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: COLORS.canvas },
  topHeader: {
    backgroundColor: COLORS.canvas,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  headerInner: {
    width: '100%',
    maxWidth: 1160,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: COLORS.inkPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandMarkText: { color: COLORS.canvas, fontWeight: '700', fontSize: 15 },
  brandTitle: { fontSize: 18, fontWeight: '700', color: COLORS.inkPrimary, letterSpacing: -0.4 },
  brandTag: { fontSize: 11, color: COLORS.inkMuted },
  desktopNav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.subtle,
    padding: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  navPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 9 },
  navPillActive: { backgroundColor: COLORS.surface },
  navPillText: { fontSize: 13, fontWeight: '500', color: COLORS.inkSecondary },
  navPillTextActive: { color: COLORS.inkPrimary, fontWeight: '700' },
  badge: { minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 999, backgroundColor: COLORS.triage, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: COLORS.inkPrimary, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  secondaryBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderStrong, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 8 },
  secondaryBtnText: { color: COLORS.inkPrimary, fontSize: 13, fontWeight: '600' },
  triageBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: COLORS.triage, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  mainContainer: { width: '100%', maxWidth: 1160, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 18, paddingBottom: 36, gap: 14 },
  previewBanner: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderStrong, borderRadius: 12, padding: 12 },
  previewText: { flex: 1, minWidth: 220, fontSize: 13, color: COLORS.inkPrimary, lineHeight: 19 },
  alertBanner: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: COLORS.triageBg, borderWidth: 1, borderColor: COLORS.triageBorder, borderRadius: 12, padding: 12 },
  alertText: { flex: 1, minWidth: 220, fontSize: 13, color: '#7C2D12' },
  mobileNav: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.97)', borderTopWidth: 1, borderTopColor: COLORS.borderSubtle, paddingVertical: 6 },
  mobileNavBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 4 },
  mobileNavLabel: { fontSize: 11, color: COLORS.inkMuted, fontWeight: '500' },
  mobileNavLabelActive: { color: COLORS.inkPrimary, fontWeight: '700' },
  mobileBadge: { position: 'absolute', top: -4, right: -10, minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: 999, backgroundColor: COLORS.triage, alignItems: 'center', justifyContent: 'center' },
  mobileBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  toast: { position: 'absolute', bottom: 72, right: 16, backgroundColor: COLORS.inkPrimary, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  toastText: { color: '#FFFFFF', fontSize: 13, fontWeight: '500' },
});
