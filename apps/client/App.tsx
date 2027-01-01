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
import { initGoogleAuth, loadGoogleClientId } from './src/services/googleAuth';
import { COLORS } from './src/theme';
import type { NavTab } from './src/types';
import type { PlaybookId } from './src/services/playbooks';
import { formatDateISO } from './src/utils/schedule';
import { WorkspaceConfirmModal } from './src/components/WorkspaceConfirmModal';
import { AccountModal } from './src/components/AccountModal';
import { ContactsModal } from './src/components/ContactsModal';
import { AccountResetModal } from './src/components/AccountResetModal';
import { WelcomeTourModal } from './src/components/WelcomeTourModal';
import { ScreenGuideOverlay } from './src/components/ScreenGuideOverlay';
import { InstallAppBanner } from './src/components/InstallAppBanner';
import { InstallAppModal } from './src/components/InstallAppModal';
import { OfflineBanner } from './src/components/OfflineBanner';
import { PlaybookModal } from './src/components/PlaybookModal';
import { QuickStartOverlay } from './src/components/QuickStartOverlay';
import { BrandLogo } from './src/components/BrandLogo';
import { formatPurgeSummary, type PurgeScope } from './src/services/accountReset';
import {
  advanceWelcomeStep,
  completeWelcome,
  dismissPlaybookGuide,
  dismissQuickStart,
  dismissScreenTip,
  loadPersistedGuideState,
  persistGuideState,
  previousWelcomeStep,
  replayAllGuides,
  shouldShowPlaybookGuide,
  shouldShowQuickStart,
  shouldShowScreenTip,
  WELCOME_STEPS,
} from './src/services/guideEngine';
import {
  detectInstallMode,
  dismissInstallBanner,
  isInstallBannerDismissed,
  isRunningStandalone,
  type BeforeInstallPromptEvent,
} from './src/services/pwaInstall';
import { registerServiceWorker, syncAppBadge } from './src/utils/pwa';
import { BoardScreen } from './src/screens/BoardScreen';
import { TriageScreen } from './src/screens/TriageScreen';
import { PaperBridgeScreen } from './src/screens/PaperBridgeScreen';
import { RemindersScreen } from './src/screens/RemindersScreen';
import { SharedViewScreen } from './src/screens/SharedViewScreen';

export default function App() {
  const shareToken =
    Platform.OS === 'web' && typeof window !== 'undefined'
      ? window.location.pathname.match(/^\/share\/([^/]+)/)?.[1] || null
      : null;

  if (shareToken) {
    return <SharedViewScreen token={decodeURIComponent(shareToken)} />;
  }

  return <AuthenticatedApp />;
}

function AuthenticatedApp() {
  const { width } = useWindowDimensions();
  const isCompact = width < 480;
  const isDesktop = width >= 960;
  const isWideDesktop = width >= 1120;

  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (tabParam === 'day' || tabParam === 'week' || tabParam === 'month' || tabParam === 'triage' || tabParam === 'paper' || tabParam === 'reminders') {
        return tabParam;
      }
    }
    return 'day';
  });
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const dateParam = new URLSearchParams(window.location.search).get('date');
      if (dateParam && /^20\d{2}-\d{2}-\d{2}$/.test(dateParam)) {
        return dateParam;
      }
    }
    return formatDateISO(new Date());
  });
  const [toast, setToast] = useState<{
    message: string;
    action?: { label: string; onPress: () => void };
  } | null>(null);
  const [guideState, setGuideState] = useState(() => loadPersistedGuideState());
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => isRunningStandalone());
  const [installBannerDismissed, setInstallBannerDismissed] = useState<boolean>(() => isInstallBannerDismissed());
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [installingApp, setInstallingApp] = useState(false);
  const [playbookModalOpen, setPlaybookModalOpen] = useState(false);
  const [playbookInitialTemplateId, setPlaybookInitialTemplateId] = useState<PlaybookId | null>(null);
  const [quickStartModalOpen, setQuickStartModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [contactsModalOpen, setContactsModalOpen] = useState(false);
  const [contactsInitialDraftName, setContactsInitialDraftName] = useState<string | undefined>(undefined);
  const [resetModalScope, setResetModalScope] = useState<PurgeScope | null>(null);

  const openContacts = (initialName?: string) => {
    setContactsInitialDraftName(initialName);
    setContactsModalOpen(true);
  };

  const openPlaybooks = (templateId?: PlaybookId) => {
    setQuickStartModalOpen(false);
    setPlaybookInitialTemplateId(templateId ?? null);
    setPlaybookModalOpen(true);
  };

  useEffect(() => {
    persistGuideState(guideState);
  }, [guideState]);

  const handleTourNext = () => {
    setGuideState((cur) => {
      const next = advanceWelcomeStep(cur);
      if (next.welcomeOpen) {
        const target = WELCOME_STEPS[next.welcomeStep]?.targetTab;
        if (target) setActiveTab(target);
      } else {
        setActiveTab('day');
      }
      return next;
    });
  };

  const handleTourBack = () => {
    setGuideState((cur) => {
      const prev = previousWelcomeStep(cur);
      const target = WELCOME_STEPS[prev.welcomeStep]?.targetTab;
      if (target) setActiveTab(target);
      return prev;
    });
  };

  const handleTourSkip = () => {
    setGuideState((cur) => completeWelcome(cur));
  };

  const handleReplayGuides = () => {
    setActiveTab('day');
    setGuideState(replayAllGuides());
  };

  const showToast = (msg: string, action?: { label: string; onPress: () => void }) => {
    const nextToast = { message: msg, action };
    setToast(nextToast);
    setTimeout(
      () => setToast((cur) => (cur === nextToast ? null : cur)),
      action ? 10000 : 3400
    );
  };

  const household = useHousehold(selectedDate, showToast, () => setActiveTab('triage'));

  // Handle ?join=<inviteCode> household invite links and Android share_target payloads once signed in
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !household.user) return;
    const params = new URLSearchParams(window.location.search);
    const joinCode = params.get('join');
    const sharedParts = [params.get('sharedTitle'), params.get('sharedText'), params.get('sharedUrl')]
      .map((s) => (s || '').trim())
      .filter(Boolean);

    if (joinCode) {
      (async () => {
        try {
          const token = await household.user!.getIdToken();
          const res = await fetch('/v1/household/join', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({
              inviteCode: joinCode,
              name: household.user!.displayName || '',
              email: household.user!.email || '',
            }),
          });
          if (res.ok) {
            showToast('Joined your family household!');
            void household.refreshHousehold();
          } else {
            const err = await res.json().catch(() => ({}));
            showToast(err.error || 'Could not join that household invite.');
          }
        } catch {
          showToast('Could not join household while offline.');
        } finally {
          params.delete('join');
          const clean = params.toString() ? `/?${params.toString()}` : '/';
          window.history.replaceState({}, '', clean);
        }
      })();
    }

    if (sharedParts.length > 0) {
      const combined = sharedParts.join('\n');
      params.delete('sharedTitle');
      params.delete('sharedText');
      params.delete('sharedUrl');
      const clean = params.toString() ? `/?${params.toString()}` : '/';
      window.history.replaceState({}, '', clean);
      void household.ingestRaw(combined, 'sms');
    }
  }, [household.user]);

  const installMode = detectInstallMode({
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    isStandalone,
    hasDeferredPrompt: Boolean(deferredPrompt),
  });

  const handleTriggerNativeInstall = async () => {
    if (!deferredPrompt || installingApp) return;
    setInstallingApp(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsStandalone(true);
        setInstallModalOpen(false);
        setDeferredPrompt(null);
        showToast('ChaosHQ is being added to your device!');
      }
    } catch {
      // Ignore canceled/unsupported prompt errors
    } finally {
      setInstallingApp(false);
    }
  };

  const handleDismissInstallBanner = () => {
    dismissInstallBanner();
    setInstallBannerDismissed(true);
  };

  // Inject Fridge Sheet @media print CSS, PWA Service Worker, install listeners, and Google GSI script on Web
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.title = 'ChaosHQ — Family Schedule, Inbox & Fridge Sheet';
    registerServiceWorker();

    const styleEl = document.createElement('style');
    styleEl.id = 'chaoshq-print-css';
    styleEl.textContent = `
      #mobile-nav {
        padding-bottom: max(10px, env(safe-area-inset-bottom)) !important;
      }
      input[type="date"], input[type="time"] {
        max-width: 100% !important;
        min-width: 0 !important;
        box-sizing: border-box !important;
        -webkit-appearance: none !important;
        appearance: none !important;
      }
      input[type="date"]::-webkit-date-and-time-value,
      input[type="time"]::-webkit-date-and-time-value {
        text-align: left;
      }
      @media print {
        body { background: #ffffff !important; }
        #top-header, #mobile-nav, #preview-banner, #preview-overlay, #install-banner, #offline-banner, #purge-undo-banner, #quick-scan-fab, #quick-start-overlay, #quick-start-modal, #auth-alert, #workspace-alert, #paper-no-print-header, #paper-no-print-intake, #paper-no-print-toolbar, #paper-no-print-frame-header, #screen-guide-overlay, #toast-bar {
          display: none !important;
        }
      }
    `;
    document.head.appendChild(styleEl);

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsStandalone(true);
      setDeferredPrompt(null);
      setInstallModalOpen(false);
      showToast('ChaosHQ installed! Open it anytime from your home screen.');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    void loadGoogleClientId().then((id) => {
      if (id) initGoogleAuth(id);
    });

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

    return () => {
      styleEl.remove();
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const pendingTriageCount = household.triageDiffs.filter((d) => d.status === 'pending').length;

  useEffect(() => {
    syncAppBadge(pendingTriageCount);
  }, [pendingTriageCount]);
  const embedded = isEmbeddedPreview();

  const navItems: { id: NavTab; label: string; icon: keyof typeof Ionicons.glyphMap; badge?: number }[] = [
    { id: 'day', label: 'Today', icon: 'today-outline' },
    { id: 'week', label: 'Week', icon: 'calendar-outline' },
    { id: 'month', label: 'Month', icon: 'grid-outline' },
    { id: 'triage', label: 'Inbox', icon: 'mail-unread-outline', badge: pendingTriageCount },
    { id: 'paper', label: 'Paper', icon: 'print-outline' },
    { id: 'reminders', label: 'Heads-Up', icon: 'notifications-outline' },
  ];

  const openStandalone = () => {
    const url = getStandaloneUrl();
    if (url) Linking.openURL(url);
  };

  return (
    <SafeAreaView style={styles.shell}>
      <StatusBar style="dark" />

      <View style={[styles.topHeader, isCompact && styles.topHeaderCompact]} nativeID="top-header">
        <View style={[styles.headerInner, isCompact && { gap: 6 }]}>
          <Pressable
            style={styles.brandLockup}
            onPress={() => {
              setActiveTab('day');
              setSelectedDate(formatDateISO(new Date()));
            }}
            accessibilityRole="button"
            accessibilityLabel="Return to Today"
          >
            <BrandLogo
              size={isDesktop ? 'md' : 'sm'}
              tagline={isWideDesktop ? 'Family schedule, minus the chaos' : undefined}
              badge={
                household.authReady && !household.user && width >= 460 ? (
                  <View style={{ backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#F59E0B', borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1 }}>
                    <Text style={{ fontSize: 10, fontWeight: '800', color: '#92400E', letterSpacing: 0.4 }}>
                      PREVIEW
                    </Text>
                  </View>
                ) : undefined
              }
            />
          </Pressable>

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
                      color={active ? COLORS.primary : COLORS.inkSecondary}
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

          <View style={[styles.headerActions, isCompact && { gap: 5 }]}>
            {Platform.OS === 'web' && installMode !== 'installed' && (
              <Pressable
                style={[styles.installHeaderBtn, isCompact && styles.compactIconBtn]}
                onPress={() => setInstallModalOpen(true)}
                accessibilityLabel="Install ChaosHQ app"
              >
                <Ionicons name="download-outline" size={15} color={COLORS.sage} />
                {isWideDesktop && <Text style={styles.installHeaderBtnText}>Install</Text>}
              </Pressable>
            )}

            <Pressable
              style={[styles.guideBtn, isCompact && styles.compactIconBtn]}
              onPress={() => setQuickStartModalOpen(true)}
              accessibilityLabel="Open Quick Start and Guide"
            >
              <Ionicons name="help-circle-outline" size={16} color={COLORS.primary} />
              {isWideDesktop && <Text style={styles.guideBtnText}>Guide</Text>}
            </Pressable>

            {household.user ? (
              <Pressable
                style={[styles.accountBtn, isCompact && styles.compactIconBtn]}
                onPress={() => setAccountModalOpen(true)}
                accessibilityLabel="Open Account and Data settings"
              >
                <View style={styles.accountAvatar}>
                  <Text style={styles.accountAvatarText}>
                    {(household.user.displayName?.[0] || household.user.email?.[0] || 'A').toUpperCase()}
                  </Text>
                </View>
                {!isCompact && (
                  <Text style={styles.secondaryBtnText} numberOfLines={1}>
                    {household.user.displayName?.split(' ')[0] || 'Account'}
                  </Text>
                )}
              </Pressable>
            ) : (
              <Pressable
                style={[styles.primaryBtn, isCompact && styles.compactAuthBtn]}
                onPress={household.signIn}
              >
                <Ionicons name="log-in-outline" size={15} color="#FFFFFF" />
                <Text style={styles.primaryBtnText} numberOfLines={1}>
                  {width >= 640 && (!isDesktop || isWideDesktop) ? 'Sign in with Google' : 'Sign in'}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.mainContainer, !isDesktop && { paddingBottom: 92 }]}
      >
        {(household.authError || household.needsExternalBrowser) && (
          <View style={styles.alertBanner} nativeID="auth-alert" role="alert">
            <Text style={styles.alertText}>
              {household.authError || 'Open ChaosHQ in a standalone browser window to sign in with Google.'}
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
            <Text style={[styles.previewText, { flex: 1, minWidth: 180 }]}>
              <Text style={{ fontWeight: '700' }}>Preview Ideas</Text> · Sample suggestions to show how it works. Sign in to add your own.
            </Text>
            <Pressable
              style={styles.discoverPill}
              onPress={() => {
                if (Platform.OS === 'web' && typeof window !== 'undefined') {
                  window.location.href = '/share/demo';
                }
              }}
            >
              <Ionicons name="link-outline" size={12} color={COLORS.sage} />
              <Text style={[styles.discoverPillText, { color: COLORS.sage }]}>Preview Shared Link</Text>
            </Pressable>
            {embedded && (
              <Pressable style={styles.primaryBtn} onPress={openStandalone}>
                <Ionicons name="open-outline" size={14} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>Open to Sign In</Text>
              </Pressable>
            )}
          </View>
        )}

        <OfflineBanner />

        {household.user && household.lastPurgeUndo && (
          <View style={styles.undoBanner} nativeID="purge-undo-banner" role="status">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 200 }}>
              <Ionicons name="arrow-undo-circle-outline" size={18} color={COLORS.sage} />
              <Text style={styles.undoBannerText}>
                <Text style={{ fontWeight: '700' }}>
                  {household.lastPurgeUndo.scope === 'calendars' ? 'Calendars purged' : 'Account data cleared'}
                </Text>
                {' · '}
                {formatPurgeSummary(household.lastPurgeUndo.counts, household.lastPurgeUndo.scope)}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <Pressable
                style={[styles.undoRestoreBtn, household.purgeBusy && { opacity: 0.6 }]}
                onPress={() => void household.undoLastPurge()}
                disabled={household.purgeBusy}
              >
                <Ionicons name="arrow-undo-outline" size={14} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>
                  {household.purgeBusy ? 'Restoring...' : 'Undo & Restore'}
                </Text>
              </Pressable>
              <Pressable
                style={[styles.secondaryBtn, household.workspaceBusy && { opacity: 0.6 }]}
                onPress={() => void household.pullFromGoogleCalendar()}
                disabled={household.workspaceBusy}
              >
                <Ionicons name="sync-outline" size={14} color={COLORS.inkPrimary} />
                <Text style={styles.secondaryBtnText}>Reimport Calendar</Text>
              </Pressable>
              <Pressable
                style={styles.undoDismissBtn}
                onPress={household.dismissPurgeUndo}
                accessibilityLabel="Dismiss undo banner"
              >
                <Ionicons name="close" size={16} color={COLORS.inkSecondary} />
              </Pressable>
            </View>
          </View>
        )}

        {Platform.OS === 'web' && Boolean(household.user) && household.events.length > 0 && (
          <InstallAppBanner
            visible={!installBannerDismissed && !guideState.welcomeOpen && installMode !== 'installed'}
            mode={installMode}
            onPressInstall={() => {
              if (installMode === 'native_prompt') {
                void handleTriggerNativeInstall();
              } else {
                setInstallModalOpen(true);
              }
            }}
            onDismiss={handleDismissInstallBanner}
          />
        )}

        <QuickStartOverlay
          visible={shouldShowQuickStart(guideState, activeTab, {
            isSignedIn: Boolean(household.user),
            eventCount: household.events.length,
          })}
          isSignedIn={Boolean(household.user)}
          installMode={installMode}
          onOpenPlaybooks={() => openPlaybooks()}
          onKickstartPlaybook={(templateId) => openPlaybooks(templateId)}
          onJumpToInbox={() => setActiveTab('triage')}
          onJumpToPaper={() => setActiveTab('paper')}
          onJumpToSharing={() => setActiveTab('reminders')}
          onOpenInstall={() => setInstallModalOpen(true)}
          onSignIn={household.signIn}
          onOpenDemoShare={() => {
            if (Platform.OS === 'web' && typeof window !== 'undefined') {
              window.location.href = '/share/demo';
            }
          }}
          onStartTour={handleReplayGuides}
          onDismiss={() => setGuideState((cur) => dismissQuickStart(cur))}
        />

        <ScreenGuideOverlay
          tab={activeTab}
          isSignedIn={Boolean(household.user)}
          visible={
            shouldShowScreenTip(guideState, activeTab) &&
            !(activeTab === 'day' && !household.user) &&
            !(Boolean(household.user) && household.events.length === 0 && (activeTab === 'day' || activeTab === 'week' || activeTab === 'month'))
          }
          onDismiss={() => setGuideState((cur) => dismissScreenTip(cur, activeTab))}
        />

        {(activeTab === 'day' || activeTab === 'week' || activeTab === 'month') && (
          <BoardScreen
            mode={activeTab}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            onSwitchMode={setActiveTab}
            events={household.events}
            tasks={household.tasks}
            contacts={household.contacts}
            householdMembers={household.householdMembers}
            currentUserName={household.user?.displayName || ''}
            pendingTriageCount={pendingTriageCount}
            onJumpToTriage={() => setActiveTab('triage')}
            onIngestRaw={household.ingestRaw}
            onCreateRideShareLink={async (ev) => {
              if (!household.user) return '/share/demo';
              try {
                const token = await household.user.getIdToken();
                const res = await fetch('/v1/magic-links', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                  },
                  body: JSON.stringify({
                    label: ev.title,
                    permission: 'claim_logistics',
                    groupTag: ev.groupTag || '',
                    expiresInDays: 7,
                  }),
                });
                if (!res.ok) return null;
                const body = (await res.json()) as { sharePath?: string };
                return body.sharePath || null;
              } catch {
                return null;
              }
            }}
            onOpenContacts={openContacts}
            onQuickSaveContact={(name) =>
              household.createContact({ name, role: 'other', phone: '', email: '', notes: '' })
            }
            onCreateEvent={household.createEvent}
            onUpdateEvent={household.updateEvent}
            onUpdateEventPeople={household.updateEventPeople}
            onDeleteEvent={household.deleteEvent}
            onToggleChip={(event, chipId) => {
              setGuideState((cur) => dismissScreenTip(cur, 'day'));
              return household.toggleChip(event, chipId);
            }}
            onAddChip={household.addChip}
            onToggleRider={(event, riderName) => {
              setGuideState((cur) => dismissScreenTip(cur, 'day'));
              return household.toggleRider(event, riderName);
            }}
            onCreateTask={household.createTask}
            onToggleTask={household.toggleTask}
            onDeleteTask={household.deleteTask}
            onClearAllTasks={household.clearAllTasks}
            onPushEventToCalendar={household.requestPushEventToCalendar}
            onPushTaskToGoogleTasks={household.requestPushTaskToGoogleTasks}
            onScanPhoto={household.ingestPhoto}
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
            onIngestPhoto={household.ingestPhoto}
            onApproveAllPending={household.approveAllPendingDiffs}
            onResolveDiff={household.resolveDiff}
          />
        )}

        {activeTab === 'paper' && (
          <PaperBridgeScreen
            selectedDate={selectedDate}
            events={household.events}
            tasks={household.tasks}
            pendingInboxCount={pendingTriageCount}
            familyLabel={
              household.user?.displayName
                ? `${household.user.displayName.split(' ').slice(-1)[0]} Family`
                : 'Sample Family'
            }
            onJumpToInbox={() => setActiveTab('triage')}
            onToast={showToast}
            onIngestPaperNote={household.ingestRaw}
            onIngestPaperPhoto={household.ingestPhoto}
          />
        )}

        {activeTab === 'reminders' && (
          <RemindersScreen
            prefs={household.reminderPrefs}
            events={household.events}
            triageDiffs={household.triageDiffs}
            user={household.user}
            installMode={installMode}
            onOpenInstallGuide={() => setInstallModalOpen(true)}
            onToast={showToast}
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

      <AccountModal
        visible={accountModalOpen}
        user={household.user}
        ownedEventsCount={household.ownedEventsCount}
        triageCount={household.triageDiffs.length}
        tasksCount={household.tasks.length}
        contactsCount={household.contacts.length}
        workspaceAuthorized={household.workspaceAuthorized}
        workspaceBusy={household.workspaceBusy}
        purgeBusy={household.purgeBusy}
        lastPurgeUndo={household.lastPurgeUndo}
        onClose={() => setAccountModalOpen(false)}
        onSignOut={household.signOut}
        onAuthorizeWorkspace={household.authorizeWorkspace}
        onPullGoogleCalendar={household.pullFromGoogleCalendar}
        onOpenResetModal={(scope) => setResetModalScope(scope)}
        onUndoLastPurge={household.undoLastPurge}
        onDismissPurgeUndo={household.dismissPurgeUndo}
        onOpenHeadsUp={() => setActiveTab('reminders')}
        onOpenContacts={() => openContacts()}
      />

      <ContactsModal
        visible={contactsModalOpen}
        contacts={household.contacts}
        householdMembers={household.householdMembers}
        isSignedIn={Boolean(household.user)}
        initialDraftName={contactsInitialDraftName}
        onClose={() => {
          setContactsModalOpen(false);
          setContactsInitialDraftName(undefined);
        }}
        onCreateContact={household.createContact}
        onUpdateContact={household.updateContact}
        onDeleteContact={household.deleteContact}
      />

      <AccountResetModal
        visible={resetModalScope !== null}
        initialScope={resetModalScope ?? 'calendars'}
        busy={household.purgeBusy || household.workspaceBusy}
        eventsCount={household.ownedEventsCount}
        triageCount={household.triageDiffs.length}
        tasksCount={household.tasks.length}
        workspaceAuthorized={household.workspaceAuthorized}
        onCancel={() => setResetModalScope(null)}
        onPurgeCalendars={async (reimportAfter) => {
          setResetModalScope(null);
          await household.purgeCalendars({ reimportAfter });
        }}
        onPurgeAccount={async () => {
          setResetModalScope(null);
          await household.purgeAccountData();
        }}
      />

      <WelcomeTourModal
        visible={guideState.welcomeOpen}
        isSignedIn={Boolean(household.user)}
        stepIndex={guideState.welcomeStep}
        onNext={handleTourNext}
        onBack={handleTourBack}
        onSkip={handleTourSkip}
      />

      <InstallAppModal
        visible={installModalOpen}
        mode={installMode}
        installing={installingApp}
        onTriggerNativeInstall={handleTriggerNativeInstall}
        onClose={() => setInstallModalOpen(false)}
      />

      <PlaybookModal
        visible={playbookModalOpen}
        user={household.user}
        defaultStartDate={selectedDate}
        initialTemplateId={playbookInitialTemplateId}
        showGuide={shouldShowPlaybookGuide(guideState)}
        onDismissGuide={() => setGuideState((cur) => dismissPlaybookGuide(cur))}
        onClose={() => {
          setPlaybookModalOpen(false);
          setPlaybookInitialTemplateId(null);
        }}
        onToast={showToast}
        onLaunchPlaybook={household.launchPlaybook}
      />

      <QuickStartOverlay
        visible={quickStartModalOpen}
        asModal
        isSignedIn={Boolean(household.user)}
        installMode={installMode}
        onOpenPlaybooks={() => openPlaybooks()}
        onKickstartPlaybook={(templateId) => openPlaybooks(templateId)}
        onJumpToInbox={() => {
          setQuickStartModalOpen(false);
          setActiveTab('triage');
        }}
        onJumpToPaper={() => {
          setQuickStartModalOpen(false);
          setActiveTab('paper');
        }}
        onJumpToSharing={() => {
          setQuickStartModalOpen(false);
          setActiveTab('reminders');
        }}
        onOpenInstall={() => {
          setQuickStartModalOpen(false);
          setInstallModalOpen(true);
        }}
        onSignIn={() => {
          setQuickStartModalOpen(false);
          void household.signIn();
        }}
        onOpenDemoShare={() => {
          setQuickStartModalOpen(false);
          if (Platform.OS === 'web' && typeof window !== 'undefined') {
            window.location.href = '/share/demo';
          }
        }}
        onStartTour={() => {
          setQuickStartModalOpen(false);
          handleReplayGuides();
        }}
        onDismiss={() => setQuickStartModalOpen(false)}
      />

      {!isDesktop && (
        <View style={styles.mobileNav} nativeID="mobile-nav">
          {navItems
            .filter((item) => item.id !== 'month')
            .map((item) => {
              const active =
                activeTab === item.id || (activeTab === 'month' && item.id === 'week');
              return (
                <Pressable
                  key={item.id}
                  style={styles.mobileNavBtn}
                  onPress={() => setActiveTab(item.id)}
                >
                  <View style={{ position: 'relative' }}>
                    <Ionicons
                      name={item.icon}
                      size={20}
                      color={active ? COLORS.primary : COLORS.inkMuted}
                    />
                    {item.badge ? (
                      <View style={styles.mobileBadge}>
                        <Text style={styles.mobileBadgeText}>{item.badge}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={[styles.mobileNavLabel, active && styles.mobileNavLabelActive]}
                    numberOfLines={1}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
        </View>
      )}

      {toast && (
        <View style={styles.toast} nativeID="toast-bar">
          <Text style={styles.toastText}>{toast.message}</Text>
          {toast.action && (
            <Pressable
              style={styles.toastActionBtn}
              onPress={() => {
                const fn = toast.action?.onPress;
                setToast(null);
                fn?.();
              }}
            >
              <Text style={styles.toastActionText}>{toast.action.label}</Text>
            </Pressable>
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, width: '100%', maxWidth: '100%', overflow: 'hidden', backgroundColor: COLORS.canvas },
  topHeader: {
    width: '100%',
    backgroundColor: COLORS.canvas,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  topHeaderCompact: {
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  headerInner: {
    width: '100%',
    maxWidth: 1152,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1, minWidth: 0 },
  brandMark: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandMarkText: { color: COLORS.onPrimary, fontWeight: '700', fontSize: 15 },
  brandTitle: { fontSize: 18, fontWeight: '700', color: COLORS.inkPrimary, letterSpacing: -0.4 },
  brandTag: { fontSize: 11, color: COLORS.inkMuted },
  desktopNav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.surfaceLow,
    padding: 4,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    flexShrink: 0,
  },
  navPill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 34, paddingHorizontal: 12, borderRadius: 9999 },
  navPillActive: { backgroundColor: COLORS.surface },
  navPillText: { fontSize: 13, fontWeight: '600', color: COLORS.inkSecondary },
  navPillTextActive: { color: COLORS.primary, fontWeight: '700' },
  badge: { minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 9999, backgroundColor: COLORS.triage, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  compactIconBtn: {
    width: 34,
    height: 34,
    paddingHorizontal: 0,
    paddingVertical: 0,
    paddingLeft: 0,
    paddingRight: 0,
    paddingTop: 0,
    paddingBottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactAuthBtn: { height: 34, paddingHorizontal: 10, paddingVertical: 0, justifyContent: 'center' },
  installHeaderBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, height: 34, backgroundColor: COLORS.sageBg, borderWidth: 1, borderColor: COLORS.sageBorder, paddingHorizontal: 10, borderRadius: 10 },
  installHeaderBtnText: { color: COLORS.sage, fontSize: 12, fontWeight: '700' },
  quickStartHeaderBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, height: 34, backgroundColor: COLORS.surfaceLow, borderWidth: 1, borderColor: COLORS.borderStrong, paddingHorizontal: 10, borderRadius: 10 },
  quickStartHeaderBtnText: { color: COLORS.primary, fontSize: 12, fontWeight: '700' },
  guideBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, height: 34, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderStrong, paddingHorizontal: 10, borderRadius: 10 },
  guideBtnText: { color: COLORS.inkSecondary, fontSize: 12, fontWeight: '600' },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 34, backgroundColor: COLORS.primary, paddingHorizontal: 13, borderRadius: 10 },
  primaryBtnText: { color: COLORS.onPrimary, fontSize: 13, fontWeight: '700' },
  secondaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 34, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderStrong, paddingHorizontal: 11, borderRadius: 10 },
  secondaryBtnText: { color: COLORS.inkPrimary, fontSize: 13, fontWeight: '600' },
  accountBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 34, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderStrong, paddingLeft: 5, paddingRight: 11, borderRadius: 999 },
  accountAvatar: { width: 24, height: 24, borderRadius: 12, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  accountAvatarText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '700' },
  triageBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 34, backgroundColor: COLORS.triage, paddingHorizontal: 12, borderRadius: 10 },
  mainContainer: { width: '100%', maxWidth: 1152, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 20, paddingBottom: 36, gap: 16 },
  previewBanner: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: COLORS.surfaceLow, borderWidth: 1, borderColor: COLORS.borderStrong, borderRadius: 16, padding: 12 },
  previewText: { fontSize: 13, color: COLORS.inkPrimary, lineHeight: 18 },
  discoverPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderStrong, borderRadius: 9999, paddingHorizontal: 9, paddingVertical: 4 },
  discoverPillText: { fontSize: 11.5, fontWeight: '700', color: COLORS.primary },
  alertBanner: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: COLORS.triageBg, borderWidth: 1, borderColor: COLORS.triageBorder, borderRadius: 16, padding: 14 },
  alertText: { flex: 1, minWidth: 220, fontSize: 13, color: '#7C2D12' },
  undoBanner: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: COLORS.sageBg, borderWidth: 1, borderColor: COLORS.sageBorder, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 11 },
  undoBannerText: { flex: 1, fontSize: 13, color: COLORS.onSageContainer, lineHeight: 18 },
  undoRestoreBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 34, backgroundColor: COLORS.sage, paddingHorizontal: 12, borderRadius: 10 },
  undoDismissBtn: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderSubtle },
  mobileNav: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.97)', borderTopWidth: 1, borderTopColor: COLORS.borderSubtle, paddingTop: 6, paddingBottom: 10, paddingHorizontal: 4 },
  mobileNavBtn: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 4, paddingHorizontal: 1 },
  mobileNavLabel: { fontSize: 10, letterSpacing: -0.2, color: COLORS.inkMuted, fontWeight: '600', textAlign: 'center' },
  mobileNavLabelActive: { color: COLORS.primary, fontWeight: '700' },
  mobileBadge: { position: 'absolute', top: -4, right: -10, minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: 999, backgroundColor: COLORS.triage, alignItems: 'center', justifyContent: 'center' },
  mobileBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  toast: {
    position: 'absolute',
    bottom: 72,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.inkPrimary,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    maxWidth: 380,
  },
  toastText: { color: '#FFFFFF', fontSize: 13, fontWeight: '500', flexShrink: 1 },
  toastActionBtn: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  toastActionText: { color: '#99EFE5', fontSize: 12.5, fontWeight: '700' },
});
