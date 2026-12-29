import { describe, expect, test } from 'bun:test';
import {
  advanceWelcomeStep,
  completeWelcome,
  createInitialGuideState,
  dismissScreenTip,
  previousWelcomeStep,
  replayAllGuides,
  SCREEN_GUIDES,
  shouldShowScreenTip,
  WELCOME_STEPS,
} from './guideEngine';
import type { NavTab } from '../types';

describe('guideEngine', () => {
  test('new users start with Welcome Tour open and screen tips hidden until tour closes', () => {
    const state = createInitialGuideState();
    expect(state.welcomeOpen).toBe(true);
    expect(state.welcomeStep).toBe(0);
    expect(shouldShowScreenTip(state, 'day')).toBe(false);
  });

  test('advancing through all welcome steps completes the tour and reveals screen tips', () => {
    let state = createInitialGuideState();
    for (let i = 0; i < WELCOME_STEPS.length; i++) {
      state = advanceWelcomeStep(state);
    }
    expect(state.welcomeOpen).toBe(false);
    expect(state.welcomeCompleted).toBe(true);
    expect(shouldShowScreenTip(state, 'day')).toBe(true);
  });

  test('previousWelcomeStep clamps at 0', () => {
    const s0 = createInitialGuideState();
    expect(previousWelcomeStep(s0).welcomeStep).toBe(0);
    const s1 = advanceWelcomeStep(s0);
    expect(previousWelcomeStep(s1).welcomeStep).toBe(0);
  });

  test('dismissing a screen tip only hides that tab and replayAllGuides restores everything', () => {
    let state = completeWelcome(createInitialGuideState());
    state = dismissScreenTip(state, 'day');
    expect(shouldShowScreenTip(state, 'day')).toBe(false);
    expect(shouldShowScreenTip(state, 'triage')).toBe(true);

    const replayed = replayAllGuides();
    expect(replayed.welcomeOpen).toBe(true);
    expect(replayed.dismissedTabs.day).toBe(false);
  });

  test('every navigation tab has a contextual screen guide with interaction tips', () => {
    const tabs: NavTab[] = ['day', 'week', 'month', 'triage', 'paper', 'reminders'];
    for (const tab of tabs) {
      expect(SCREEN_GUIDES[tab]).toBeDefined();
      expect(SCREEN_GUIDES[tab].interactions.length).toBeGreaterThanOrEqual(2);
    }
  });
});
