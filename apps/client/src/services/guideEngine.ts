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
    body: 'Pick a Family Playbook — like School Carpool, Sports Season, Sitter Night, or Meal Train — to auto-build runs, AM/PM riders, and Who’s On It? spots in one tap.',
    highlight: 'Invite neighbors by Email or SMS right during setup — or open "My Playbooks" anytime to invite more people and extend runs by +2 weeks.',
    targetTab: 'day',
    icon: 'sparkles-outline',
  },
  {
    id: 'carpools-coorganizers',
    title: 'Multi-Family Carpools & Co-Organizers',
    body: 'Neighbors can open your link with zero login to claim single or recurring runs and toggle AM/PM riders. Neighbors who also use ChaosHQ can tap "Add to My Board" to see carpool runs alongside their own plans.',
    highlight: 'Promote any neighbor to Co-Organizer in Heads-Up so they can extend the carpool too — every family’s private calendar stays completely separate.',
    targetTab: 'reminders',
    icon: 'car-outline',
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
    title: 'Today, Riders & Who’s On It?',
    body: 'See today’s schedule (including shared carpools you follow) alongside your Don’t Forget list. Tap any helper pill to claim pickup, driving, or snacks, or tap a kid’s name to toggle AM/PM riders.',
    highlight: 'Tap "Text Today’s Plan" to share a clean, private-safe summary straight to your phone’s Messages or WhatsApp.',
    targetTab: 'day',
    icon: 'today-outline',
  },
  {
    id: 'channels-headsup',
    title: 'Push Alerts, Email, SMS & Fridge Sheet',
    body: 'Turn on live Web Push phone alerts (silent during Do Not Disturb) so you hear immediately when a neighbor claims a spot or Inbox updates arrive. Print a crisp weekly Fridge Sheet anytime.',
    highlight: 'Check live Push, Email, and SMS channel status in Heads-Up — and replay this guide anytime with the ? Guide button.',
    targetTab: 'reminders',
    icon: 'notifications-outline',
  },
];

export const SCREEN_GUIDES: Record<NavTab, ScreenGuide> = {
  day: {
    tab: 'day',
    title: 'How Today works',
    summary: 'Your daily command view for family plans, shared carpools, helpers, and prep reminders.',
    interactions: [
      {
        icon: 'sparkles-outline',
        label: 'Playbooks (Create, Edit & Invite)',
        detail: 'Tap "Playbooks" above to start a Carpool/Sports/Sitter routine — or open "My Playbooks" to invite neighbors by Email/SMS and extend +2 weeks.',
      },
      {
        icon: 'hand-left-outline',
        label: 'Tap helpers & AM/PM riders',
        detail: 'Claim or unclaim pickup, driving, or snacks in one tap, or tap any kid’s name on a carpool run to mark them not riding.',
      },
      {
        icon: 'car-outline',
        label: 'Followed Shared Carpools',
        detail: 'Plans with a green "Shared" badge come from a group you added to your board — claim spots or toggle riders right from Today.',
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
    title: 'How Heads-Up, Alerts & Sharing work',
    summary: 'Live Web Push, Email & SMS channels, Shared Carpool Co-Organizers, Magic Links, and Email-to-Inbox.',
    interactions: [
      {
        icon: 'notifications-outline',
        label: 'Push, Email & SMS Channels',
        detail: 'Turn on live Web Push alerts (respects Do Not Disturb), tap "Send Test Alert", and see live Push/Email/SMS status pills.',
      },
      {
        icon: 'car-outline',
        label: 'Shared Carpools & Co-Organizers',
        detail: 'Promote a neighbor to Co-Organizer so they can extend carpool runs by +2 weeks without accessing your private family calendar.',
      },
      {
        icon: 'link-outline',
        label: 'Magic Links, Family Invites & Email-to-Inbox',
        detail: 'Create zero-login caregiver links, invite up to 6 household members, or forward school newsletters to your private Inbox email.',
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
