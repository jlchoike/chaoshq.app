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

export type GuideMode = 'preview' | 'signed_in';

export interface SharedGuideContent {
  title: string;
  steps: { bold: string; detail: string }[];
}

export const WELCOME_STEPS: WelcomeStep[] = [
  {
    id: 'welcome',
    title: 'Welcome to ChaosHQ',
    body: 'Your family’s calm home base for school runs, activities, appointments, and reminders — sitting right on top of Google Calendar and Google Tasks.',
    highlight: 'Everything you add here stays in sync with your family — sign in with Google once and your board is ready.',
    targetTab: 'day',
    icon: 'home-outline',
  },
  {
    id: 'playbooks',
    title: 'Start in 30 Seconds with Playbooks',
    body: 'Pick a Family Playbook — like School Carpool, Sports Season, Sitter Night, or Meal Train — to auto-build runs, AM/PM riders, and Who’s On It? spots in one tap.',
    highlight: 'Create your Playbook, then tap Messages or Email to launch your default app and pick contacts directly — or open "My Playbooks" anytime to share again and extend runs by +2 weeks.',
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
    highlight: 'Check live Push, Email, and Native SMS status in Heads-Up — and replay this guide anytime with the ? Guide button.',
    targetTab: 'reminders',
    icon: 'notifications-outline',
  },
];

export const PREVIEW_WELCOME_STEPS: WelcomeStep[] = [
  {
    id: 'welcome',
    title: 'Explore ChaosHQ with a Sample Family Week',
    body: 'You’re browsing a live sample week (school drop-offs, soccer, dentist, and family dinner) so you can see how ChaosHQ tames a real household schedule.',
    highlight: 'Click around freely — nothing is saved until you sign in with Google to start your own clean family calendar.',
    targetTab: 'day',
    icon: 'home-outline',
  },
  {
    id: 'playbooks',
    title: 'Preview Playbooks & Magic Links',
    body: 'Open "Playbooks" to see how School Carpool, Sports Season, Sitter Night, and Meal Train auto-build recurring runs with AM/PM riders and Who’s On It? spots.',
    highlight: 'Want to see what a neighbor or sitter sees? Tap "Preview Shared Link" in Quick Start to try Carpool, Sports, and Sitter views with zero login.',
    targetTab: 'day',
    icon: 'sparkles-outline',
  },
  {
    id: 'carpools-coorganizers',
    title: 'Multi-Family Carpools Without Merging Calendars',
    body: 'Neighbors can claim recurring days and toggle AM/PM riders from a private-safe link, or tap "Add to My Board" if they use ChaosHQ too.',
    highlight: 'Organizers can promote a neighbor to Co-Organizer so nobody is a bottleneck — while every family’s private plans stay hidden.',
    targetTab: 'reminders',
    icon: 'car-outline',
  },
  {
    id: 'photo-inbox',
    title: 'Try the Sample Inbox (Triage Firewall)',
    body: 'Check the Inbox tab to see sample coach texts and flyers waiting for approval. Nothing touches Google Calendar until you tap Add or Update.',
    highlight: 'Once signed in, you can snap a photo of a full-month wall calendar and approve every date in one click.',
    targetTab: 'triage',
    icon: 'camera-outline',
  },
  {
    id: 'today',
    title: 'Walk Through Today & Who’s On It?',
    body: 'Look at the sample runs on Today: open amber pills show what still needs a driver, pickup, or snack, and green pills show who’s covered.',
    highlight: 'Try "Text Today’s Plan" to preview how private work blocks are automatically hidden before texting grandparents or sitters.',
    targetTab: 'day',
    icon: 'today-outline',
  },
  {
    id: 'channels-headsup',
    title: 'Ready to Start Your Real Family Hub?',
    body: 'When you sign in with Google, sample data disappears automatically and you get a clean board synced with Google Calendar, live Web Push alerts, Email, and Native Phone SMS.',
    highlight: 'You can replay this walkthrough anytime using the ? Guide button in the top bar.',
    targetTab: 'reminders',
    icon: 'notifications-outline',
  },
];

export function getWelcomeSteps(mode: GuideMode): WelcomeStep[] {
  return mode === 'preview' ? PREVIEW_WELCOME_STEPS : WELCOME_STEPS;
}

export const SCREEN_GUIDES: Record<NavTab, ScreenGuide> = {
  day: {
    tab: 'day',
    title: 'How Today works',
    summary: 'Your daily command view for family plans, shared carpools, helpers, and prep reminders.',
    interactions: [
      {
        icon: 'sparkles-outline',
        label: 'Playbooks (Create, Edit & Invite)',
        detail: 'Tap "Playbooks" above to start a Carpool/Sports/Sitter routine — or open "My Playbooks" to invite neighbors by Email or SMS and extend +2 weeks.',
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
    summary: 'Live Web Push, Email & Native SMS channels, Shared Carpool Co-Organizers, Magic Links, and Email-to-Inbox.',
    interactions: [
      {
        icon: 'notifications-outline',
        label: 'Push, Email & Native SMS',
        detail: 'Turn on live Web Push alerts (respects Do Not Disturb), tap "Send Test Alert", and see live channel status pills.',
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

export function getScreenGuide(tab: NavTab, mode: GuideMode): ScreenGuide {
  const base = SCREEN_GUIDES[tab];
  if (mode === 'signed_in') return base;
  if (tab === 'day') {
    return {
      tab: 'day',
      title: 'Previewing Today (Sample Family Week)',
      summary: 'Walk through the sample runs below to see how ChaosHQ organizes a busy day.',
      interactions: [
        {
          icon: 'hand-left-outline',
          label: 'Explore the sample helper pills',
          detail: 'Notice how open amber spots ("Needs someone") stand out from claimed green spots — sign in to save your own.',
        },
        {
          icon: 'eye-off-outline',
          label: 'Private work blocks stay hidden',
          detail: 'Tap "Text Today’s Plan" to see how Busy (hidden) work events are automatically stripped before sharing.',
        },
        {
          icon: 'sparkles-outline',
          label: 'Browse all 8 Playbooks',
          detail: 'Tap "Playbooks" above to preview Carpool, Sports Season, Sitter Night, and Meal Train templates.',
        },
      ],
    };
  }
  if (tab === 'triage') {
    return {
      tab: 'triage',
      title: 'Previewing Your Inbox (Sample Updates)',
      summary: 'See how coach texts, flyers, and calendar photos wait here before touching your calendar.',
      interactions: [
        {
          icon: 'checkmark-done-outline',
          label: 'Inspect the sample waiting cards',
          detail: 'Each card shows where it came from and lets you edit time/location before tapping Add or Skip.',
        },
        {
          icon: 'log-in-outline',
          label: 'Sign in to scan real photos & sync Google',
          detail: 'Once signed in, sample cards clear automatically and you can scan full-month wall calendars or pull Google Calendar.',
        },
      ],
    };
  }
  return {
    ...base,
    title: `Previewing ${base.title.replace(/^How\s+/i, '').replace(/\s+works?$/i, '')} (Sample Data)`,
  };
}

export function getSharedLinkGuide(
  permission: 'view_only' | 'claim_logistics' | 'propose_changes',
  isDemo: boolean
): SharedGuideContent {
  if (isDemo) {
    return {
      title: 'Sample Magic Link · Interactive Walkthrough',
      steps: [
        {
          bold: '1. Try claiming a sample run: ',
          detail: 'Type any name above (e.g., Sarah) and tap an open amber helper pill to see how neighbors pitch in with zero login.',
        },
        {
          bold: '2. Try toggling AM / PM riders: ',
          detail: 'Tap Maya or Leo on a school run to mark them not riding for that specific leg.',
        },
        {
          bold: '3. Private plans stay hidden: ',
          detail: 'Notice that private work blocks and personal reminders are never shown on a shared link.',
        },
      ],
    };
  }
  if (permission === 'view_only') {
    return {
      title: 'Quick Guide · Shared View-Only Schedule',
      steps: [
        {
          bold: '1. Always live, zero login: ',
          detail: 'Bookmark this link to check times, locations, and who’s covering pickup or driving.',
        },
        {
          bold: '2. Private family plans stay hidden: ',
          detail: 'You’re only seeing the events shared with this link.',
        },
        {
          bold: '3. Already use ChaosHQ? ',
          detail: 'Tap “Add to My Board” below so these plans appear alongside your own private family calendar.',
        },
      ],
    };
  }
  const steps = [
    {
      bold: '1. Enter your name once: ',
      detail: 'Tap any open helper pill to claim a run — or tap “Claim all [Day AM/PM]” to take your recurring days in 1 tap.',
    },
    {
      bold: '2. Toggle AM / PM riders: ',
      detail: 'Tap a kid’s name on any run to mark them as not riding for that specific morning or afternoon.',
    },
  ];
  if (permission === 'propose_changes') {
    steps.push({
      bold: '3. Need a swap or time change? ',
      detail: 'Use the note box at the bottom — it lands in the organizer’s Inbox to confirm.',
    });
  }
  steps.push({
    bold: permission === 'propose_changes' ? '4. Already use ChaosHQ? ' : '3. Already use ChaosHQ? ',
    detail: 'Tap “Add to My Board” below so these runs appear right alongside your own private family calendar.',
  });
  return {
    title: 'Quick Guide · How to coordinate on this link',
    steps,
  };
}

const GUIDE_STORAGE_KEY = 'chaoshq_guide_v3';

export interface ScreenMicroHint {
  icon: string;
  text: string;
}

/**
 * Concise 1-line contextual whisper hint shown inline on each tab.
 * Designed to teach by doing without pushing the core schedule below the fold.
 */
export function getScreenMicroHint(tab: NavTab, mode: GuideMode): ScreenMicroHint {
  if (tab === 'day') {
    return mode === 'preview'
      ? {
          icon: 'hand-left-outline',
          text: 'Tip: Tap any amber spot to claim it, or tap a rider’s name to toggle AM/PM.',
        }
      : {
          icon: 'hand-left-outline',
          text: 'Tip: Tap any open amber spot to claim it, or tap a kid’s name on a carpool run to toggle riders.',
        };
  }
  if (tab === 'week') {
    return {
      icon: 'alert-circle-outline',
      text: 'Amber badges show plans that still need a driver, pickup, or snack — tap any day to assign.',
    };
  }
  if (tab === 'month') {
    return {
      icon: 'calendar-outline',
      text: 'Tap any date to jump straight into that day’s full schedule and Don’t Forget list.',
    };
  }
  if (tab === 'triage') {
    return {
      icon: 'shield-checkmark-outline',
      text: 'Nothing touches your calendar until you tap Add or Update — snap a flyer or pull Google Calendar below.',
    };
  }
  if (tab === 'paper') {
    return {
      icon: 'print-outline',
      text: 'Print it → Write with a pen → Snap it back in — or scan a wall calendar, school schedule, or lunch order.',
    };
  }
  return {
    icon: 'notifications-outline',
    text: 'Turn on Web Push alerts, manage Magic Links, or promote a carpool Co-Organizer below.',
  };
}

export function createInitialGuideState(): GuideState {
  return {
    welcomeOpen: false,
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
  return {
    ...createInitialGuideState(),
    welcomeOpen: true,
  };
}

export function shouldShowScreenTip(state: GuideState, tab: NavTab): boolean {
  return !state.welcomeOpen && !state.dismissedTabs[tab];
}

export function shouldShowQuickStart(
  state: GuideState,
  tab: NavTab,
  context?: { isSignedIn: boolean; eventCount: number }
): boolean {
  if (state.welcomeOpen || state.quickStartDismissed) return false;
  if (tab !== 'day' && tab !== 'week' && tab !== 'month') return false;
  if (context) {
    // Only expand the full inline Quick Start card automatically when signed in on an empty board.
    return context.isSignedIn && context.eventCount === 0;
  }
  return true;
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
      welcomeOpen: false,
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
