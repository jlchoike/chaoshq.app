import { describe, expect, it } from 'bun:test';
import {
  advanceWelcomeStep,
  createInitialGuideState,
  dismissPlaybookGuide,
  dismissQuickStart,
  dismissScreenTip,
  getScreenGuide,
  getScreenMicroHint,
  getSharedLinkGuide,
  getWelcomeSteps,
  previousWelcomeStep,
  replayAllGuides,
  SCREEN_GUIDES,
  shouldShowPlaybookGuide,
  shouldShowQuickStart,
  shouldShowScreenTip,
  WELCOME_STEPS,
} from './guideEngine';
import type { NavTab } from '../types';

describe('guideEngine', () => {
  it('new users land directly on the live schedule with no blocking welcome modal', () => {
    const state = createInitialGuideState();
    expect(state.welcomeOpen).toBe(false);
    expect(state.welcomeStep).toBe(0);
    expect(WELCOME_STEPS.length).toBe(6);
    expect(shouldShowScreenTip(state, 'day')).toBe(true);
    expect(shouldShowQuickStart(state, 'day', { isSignedIn: false, eventCount: 8 })).toBe(false);
    expect(shouldShowQuickStart(state, 'day', { isSignedIn: true, eventCount: 0 })).toBe(true);
    expect(shouldShowQuickStart(state, 'day', { isSignedIn: true, eventCount: 2 })).toBe(false);
    expect(shouldShowPlaybookGuide(state)).toBe(true);
  });

  it('replaying guides opens the Welcome Tour and advancing through all steps completes it', () => {
    let state = replayAllGuides();
    expect(state.welcomeOpen).toBe(true);
    expect(shouldShowScreenTip(state, 'day')).toBe(false);
    for (let i = 0; i < WELCOME_STEPS.length - 1; i++) {
      state = advanceWelcomeStep(state);
      expect(state.welcomeOpen).toBe(true);
      expect(state.welcomeStep).toBe(i + 1);
    }
    state = advanceWelcomeStep(state);
    expect(state.welcomeOpen).toBe(false);
    expect(state.welcomeCompleted).toBe(true);
    expect(shouldShowScreenTip(state, 'day')).toBe(true);
    expect(shouldShowQuickStart(state, 'day')).toBe(true);
    expect(shouldShowQuickStart(state, 'triage')).toBe(false);
  });

  it('previousWelcomeStep clamps at 0', () => {
    const state = replayAllGuides();
    expect(previousWelcomeStep(state).welcomeStep).toBe(0);
    const step1 = advanceWelcomeStep(state);
    expect(previousWelcomeStep(step1).welcomeStep).toBe(0);
  });

  it('dismissing screen tips, quick start, or playbook guide persists independently and replayAllGuides restores all', () => {
    let state = createInitialGuideState();
    state = dismissScreenTip(state, 'day');
    state = dismissQuickStart(state);
    state = dismissPlaybookGuide(state);

    expect(shouldShowScreenTip(state, 'day')).toBe(false);
    expect(shouldShowScreenTip(state, 'triage')).toBe(true);
    expect(shouldShowQuickStart(state, 'day')).toBe(false);
    expect(shouldShowPlaybookGuide(state)).toBe(false);

    const replayed = replayAllGuides();
    expect(replayed.welcomeOpen).toBe(true);
    expect(replayed.quickStartDismissed).toBe(false);
    expect(replayed.playbookGuideDismissed).toBe(false);
    expect(replayed.dismissedTabs.day).toBe(false);
  });

  it('every navigation tab has a contextual micro-hint for progressive discovery', () => {
    const tabs: NavTab[] = ['day', 'week', 'month', 'triage', 'paper', 'reminders'];
    for (const tab of tabs) {
      expect(getScreenMicroHint(tab, 'preview').text.length).toBeGreaterThan(10);
      expect(getScreenMicroHint(tab, 'signed_in').text.length).toBeGreaterThan(10);
    }
  });

  it('every navigation tab has a contextual screen guide with interaction tips', () => {
    const tabs: NavTab[] = ['day', 'week', 'month', 'triage', 'paper', 'reminders'];
    for (const tab of tabs) {
      expect(SCREEN_GUIDES[tab]).toBeDefined();
      expect(SCREEN_GUIDES[tab].interactions.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('tailors Welcome Tour, Screen Guides, and Magic Link walkthroughs to each interaction mode', () => {
    const previewSteps = getWelcomeSteps('preview');
    const signedInSteps = getWelcomeSteps('signed_in');
    expect(previewSteps.length).toBe(signedInSteps.length);
    expect(previewSteps[0].title.toLowerCase()).toContain('sample');
    expect(signedInSteps[0].body.toLowerCase()).not.toContain('sample');
    expect(signedInSteps[0].highlight.toLowerCase()).not.toContain('preview mode');

    expect(getScreenGuide('day', 'preview').title.toLowerCase()).toContain('sample');
    expect(getScreenGuide('day', 'signed_in').title).toBe('How Today works');

    const demoShare = getSharedLinkGuide('propose_changes', true);
    expect(demoShare.title.toLowerCase()).toContain('sample');
    const viewOnlyShare = getSharedLinkGuide('view_only', false);
    expect(viewOnlyShare.title.toLowerCase()).toContain('view-only');
    const proposeShare = getSharedLinkGuide('propose_changes', false);
    expect(proposeShare.steps.length).toBe(4);
  });
});
