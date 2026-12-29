import type { NavTab } from '../types';

export interface WelcomeStep {
  id: string;
  title: string;
  body: string;
  highlight: string;
  targetTab: NavTab;
  icon: string;
}

export interface ScreenInteractionTip {
  icon: string;
  label: string;
  detail: string;
}

export interface ScreenGuide {
  tab: NavTab;
  title: string;
  summary: string;
  interactions: ScreenInteractionTip[];
}

export interface GuideState {
  welcomeOpen: boolean;
  welcomeStep: number;
  welcomeCompleted: boolean;
  quickStartDismissed: boolean;
  playbookGuideDismissed: boolean;
  dismissedTabs: Record<NavTab, boolean>;
}

export const WELCOME_STEPS: WelcomeStep[] = [
  {
    id: 'welcome',
    title: 'Welcome to ChaosHQ',
    body: 'Your family’s calm home base for school runs, activities, appointments, and reminders — sitting right on top of Google Calendar and Google Tasks.',
    highlight: 'Explore Preview Mode freely, then sign in with Google whenever you’re ready to save your family’s plans.',
    targetTab: 'day',
    icon: 'home-outline',
  },
  {
    id: 'playbooks',
    title: 'Start in 30 Seconds with Playbooks',
    body: 'Don’t build schedules from scratch. Pick a Family Playbook — like School Carpool, Sports Season, Sitter Night, or Meal Train — to auto-create runs and Who’s On It? spots in one tap.',
    highlight: 'Each Playbook creates a private-safe Magic Link so neighbors or grandparents see ONLY that routine — zero login needed.',
    targetTab: 'day',
    icon: 'sparkles-outline',
  },
  {
    id: 'photo-inbox',
    title: 'Snap a Whole Month into Your Inbox',
    body: 'Take a picture of a monthly wall calendar, school events sheet, or fridge notes — ChaosHQ reads every date into your Inbox first so nothing hits your calendar until you say yes.',
    highlight: 'Review cards inline, skip anything you don’t need, or tap "Add All" to add the whole month in one click.',
    targetTab: 'triage',
    icon: 'camera-outline',
  },
  {
    id: 'today',
    title: 'Today & Who’s On It?',
    body: 'See today’s schedule alongside your Don’t Forget list. Tap any helper pill to claim pickup, driving, or snacks so everyone knows who’s covered.',
    highlight: 'Tap "Text Today’s Plan" to share a clean, private-safe summary straight to your phone’s Messages or WhatsApp.',
    targetTab: 'day',
    icon: 'today-outline',
  },
  {
    id: 'fridge-headsup',
    title: 'Fridge Sheet, Alerts & Home Screen App',
    body: 'Print a crisp weekly sheet for the fridge, turn on gentle Heads-Up phone alerts outside Do Not Disturb, and install ChaosHQ to your home screen for offline access.',
    highlight: 'You can replay this guide or bring back Quick Start tips anytime using the ? Guide button in the top bar.',
    targetTab: 'reminders',
    icon: 'notifications-outline',
  },
];

export const SCREEN_GUIDES: Record<NavTab, ScreenGuide> = {
  day: {
    tab: 'day',
    title: 'How Today works',
    summary: 'Your daily command view for plans, helpers, Playbooks, and prep reminders.',
    interactions: [
      {
        icon: 'sparkles-outline',
        label: 'Playbooks (30-sec setup)',
        detail: 'Tap "Playbooks" above to launch a School Carpool, Sports Season, Sitter Night, or Meal Train with a scoped link.',
      },
      {
        icon: 'hand-left-outline',
        label: 'Tap any helper pill',
        detail: 'Claim or unclaim pickup, driving, or snacks in one tap, or tap "+ Pitch In" to add a spot.',
      },
      {
        icon: 'camera-outline',
        label: 'Scan Photo button',
        detail: 'Snap a monthly wall calendar or school flyer right from Today — every date lands in Inbox to review.',
      },
    ],
  },
  week: {
    tab: 'week',
    title: 'How Week works',
    summary: 'Spot busy afternoons and open helper spots across the next 7 days.',
    interactions: [
      {
        icon: 'alert-circle-outline',
        label: 'Amber "still open" counts',
        detail: 'Highlight plans that still need a driver, pickup, or snack volunteer.',
      },
      {
        icon: 'enter-outline',
        label: 'Tap any day or plan',
        detail: 'Jump straight into Today on that date to assign helpers or add prep reminders.',
      },
    ],
  },
  month: {
    tab: 'month',
    title: 'How Month works',
    summary: 'Zoom out to see the whole month at a glance.',
    interactions: [
      {
        icon: 'ellipse-outline',
        label: 'Color-coded dots',
        detail: 'Green for sports, blue for school, terracotta for family and appointments.',
      },
      {
        icon: 'calendar-outline',
        label: 'Tap any date',
        detail: 'Open that day’s full schedule and Don’t Forget list.',
      },
    ],
  },
  triage: {
    tab: 'triage',
    title: 'How your Inbox works',
    summary: 'Everything lands here for a quick yes/no before changing your family calendar.',
    interactions: [
      {
        icon: 'camera-outline',
        label: 'Photo / Calendar Scan',
        detail: 'Upload a full-month wall calendar or school sheet — every date lands in Waiting with a 1-tap "Add All" button.',
      },
      {
        icon: 'create-outline',
        label: 'Edit details & Update Plan',
        detail: 'Fix any detail inline, pick an existing plan to see "What changed", then Add, Update, or Skip.',
      },
      {
        icon: 'sync-outline',
        label: 'Google Calendar & Tasks',
        detail: 'Pull upcoming Google Calendar plans into your Inbox or bring in open Google Tasks.',
      },
    ],
  },
  paper: {
    tab: 'paper',
    title: 'How the Fridge Sheet works',
    summary: 'Bridge your digital calendar with the paper sheet on your kitchen counter.',
    interactions: [
      {
        icon: 'print-outline',
        label: 'Print Fridge Sheet',
        detail: 'Prints a clean, ink-friendly 7-day sheet with ruled "Jot Down" lines for handwritten plans.',
      },
      {
        icon: 'camera-outline',
        label: 'Snap or Type Handwritten Notes',
        detail: 'Upload a photo of your marked-up sheet or type scribbles below — everything goes to your Inbox first.',
      },
    ],
  },
  reminders: {
    tab: 'reminders',
    title: 'How Heads-Up & Sharing work',
    summary: 'Phone alerts, zero-login Magic Links, household invites, and Email-to-Inbox.',
    interactions: [
      {
        icon: 'notifications-outline',
        label: 'Phone Alerts & Do Not Disturb',
        detail: 'Turn on Web Push alerts and set your quiet hours so you only hear from us when something needs attention.',
      },
      {
        icon: 'link-outline',
        label: 'Magic Links & Family Invites',
        detail: 'Create zero-login caregiver links, invite up to 6 household members, or copy your private Email-to-Inbox address.',
      },
    ],
  },
};

const GUIDE_STORAGE_KEY = 'chaoshq_guide_v2';

export function createInitialGuideState(): GuideState {
  return {
    welcomeOpen: true,
    welcomeStep: 0,
    welcomeCompleted: false,
    quickStartDismissed: false,
    playbookGuideDismissed: false,
    dismissedTabs: {
      day: false,
      week: false,
      month: false,
      triage: false,
      paper: false,
      reminders: false,
    },
  };
}

export function advanceWelcomeStep(state: GuideState): GuideState {
  if (state.welcomeStep >= WELCOME_STEPS.length - 1) {
    return completeWelcome(state);
  }
  return {
    ...state,
    welcomeStep: state.welcomeStep + 1,
  };
}

export function previousWelcomeStep(state: GuideState): GuideState {
  return {
    ...state,
    welcomeStep: Math.max(0, state.welcomeStep - 1),
  };
}

export function completeWelcome(state: GuideState): GuideState {
  return {
    ...state,
    welcomeOpen: false,
    welcomeCompleted: true,
    welcomeStep: 0,
  };
}

export function dismissScreenTip(state: GuideState, tab: NavTab): GuideState {
  return {
    ...state,
    dismissedTabs: {
      ...state.dismissedTabs,
      [tab]: true,
    },
  };
}

export function dismissQuickStart(state: GuideState): GuideState {
  return {
    ...state,
    quickStartDismissed: true,
  };
}

export function dismissPlaybookGuide(state: GuideState): GuideState {
  return {
    ...state,
    playbookGuideDismissed: true,
  };
}

export function replayAllGuides(): GuideState {
  return createInitialGuideState();
}

export function shouldShowScreenTip(state: GuideState, tab: NavTab): boolean {
  return !state.welcomeOpen && !state.dismissedTabs[tab];
}

export function shouldShowQuickStart(state: GuideState, tab: NavTab): boolean {
  return !state.welcomeOpen && !state.quickStartDismissed && (tab === 'day' || tab === 'week' || tab === 'month');
}

export function shouldShowPlaybookGuide(state: GuideState): boolean {
  return !state.playbookGuideDismissed;
}

export function loadPersistedGuideState(): GuideState {
  const initial = createInitialGuideState();
  if (typeof window === 'undefined' || !window.localStorage) return initial;
  try {
    const raw = window.localStorage.getItem(GUIDE_STORAGE_KEY);
    if (!raw) return initial;
    const parsed = JSON.parse(raw) as Partial<GuideState>;
    return {
      welcomeOpen: parsed.welcomeCompleted ? false : Boolean(parsed.welcomeOpen ?? true),
      welcomeStep: 0,
      welcomeCompleted: Boolean(parsed.welcomeCompleted),
      quickStartDismissed: Boolean(parsed.quickStartDismissed),
      playbookGuideDismissed: Boolean(parsed.playbookGuideDismissed),
      dismissedTabs: {
        ...initial.dismissedTabs,
        ...(parsed.dismissedTabs || {}),
      },
    };
  } catch {
    return initial;
  }
}

export function persistGuideState(state: GuideState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      GUIDE_STORAGE_KEY,
      JSON.stringify({
        welcomeCompleted: state.welcomeCompleted,
        quickStartDismissed: state.quickStartDismissed,
        playbookGuideDismissed: state.playbookGuideDismissed,
        dismissedTabs: state.dismissedTabs,
      })
    );
  } catch {
    // ignore storage restrictions in private browsing
  }
}
