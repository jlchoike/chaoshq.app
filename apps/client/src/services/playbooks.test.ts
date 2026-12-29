import { describe, expect, it } from 'bun:test';
import {
  FEATURED_PLAYBOOK_IDS,
  generatePlaybookPlan,
  getFeaturedPlaybooks,
  getMorePlaybookIdeas,
  getPlaybookById,
  PLAYBOOK_TEMPLATES,
} from './playbooks';

describe('Family Playbooks engine', () => {
  it('defines all 8 family playbook templates', () => {
    expect(PLAYBOOK_TEMPLATES.length).toBe(8);
  });

  it('curates the top 3 featured playbooks and partitions the remaining 5 as ideas', () => {
    const featured = getFeaturedPlaybooks();
    const ideas = getMorePlaybookIdeas();

    expect(FEATURED_PLAYBOOK_IDS).toEqual(['school_carpool', 'sports_season', 'sitter_night']);
    expect(featured.map((t) => t.id)).toEqual(['school_carpool', 'sports_season', 'sitter_night']);
    expect(ideas.length).toBe(5);
    expect(featured.length + ideas.length).toBe(PLAYBOOK_TEMPLATES.length);

    for (const tpl of featured) {
      expect(tpl.featured).toBe(true);
      expect(tpl.badge?.length).toBeGreaterThan(0);
      expect(tpl.setupTime.length).toBeGreaterThan(0);
      expect(tpl.outcome.length).toBeGreaterThan(0);
      expect(getPlaybookById(tpl.id)?.id).toBe(tpl.id);
    }

    const featuredIds = new Set(featured.map((t) => t.id));
    for (const idea of ideas) {
      expect(featuredIds.has(idea.id)).toBe(false);
      expect(idea.featured).toBe(false);
      expect(idea.outcome.length).toBeGreaterThan(0);
      expect(getPlaybookById(idea.id)?.id).toBe(idea.id);
    }
  });

  it('generates Mon-Fri drop-off and pick-up runs for School Carpool with scoped groupTag', () => {
    // 2027-01-04 is a Monday
    const plan = generatePlaybookPlan(
      'school_carpool',
      {
        title: 'Oak Ridge Carpool',
        location: 'Oak Ridge Elementary',
        startDate: '2027-01-04',
        weeks: 2,
        note: '3 booster seats',
        morningRiders: ['Maya', 'Leo', 'Sam'],
        afternoonRiders: ['Leo', 'Sam'],
      },
      '99999'
    );

    // 10 weekdays * 2 legs (AM drop-off + PM pick-up) = 20 runs
    expect(plan.events.length).toBe(20);
    expect(plan.groupTag).toContain('school-carpool-oak-ridge-carpool');
    expect(plan.permission).toBe('propose_changes');
    expect(plan.events[0].riders?.map((r) => r.name)).toEqual(['Maya', 'Leo', 'Sam']);
    expect(plan.events[1].riders?.map((r) => r.name)).toEqual(['Leo', 'Sam']);
    for (const ev of plan.events) {
      expect(ev.groupTag).toBe(plan.groupTag);
      expect(ev.logisticsChips.length).toBe(1);
    }
  });

  it('generates Tue/Thu practices and Saturday games for Sports Season', () => {
    const plan = generatePlaybookPlan(
      'sports_season',
      {
        title: 'U10 Soccer',
        location: 'West Park',
        startDate: '2027-01-04',
        weeks: 2,
        note: 'Bring cleats',
      },
      '12345'
    );
    // 2 weeks * (2 practices + 1 Saturday game) = 6 events
    expect(plan.events.length).toBe(6);
    const saturdayGames = plan.events.filter((e) => e.title.includes('Game'));
    expect(saturdayGames.length).toBe(2);
    expect(saturdayGames[0].logisticsChips.some((c) => c.type === 'snack')).toBe(true);
  });

  it('generates valid events and unique groupTags for every playbook template', () => {
    for (const tpl of PLAYBOOK_TEMPLATES) {
      const plan = generatePlaybookPlan(
        tpl.id,
        {
          title: tpl.defaultTitle,
          location: tpl.defaultLocation,
          startDate: '2027-01-04',
          weeks: tpl.defaultWeeks,
          note: 'Test note',
        },
        '77777'
      );
      expect(plan.events.length).toBeGreaterThan(0);
      expect(plan.groupTag.length).toBeGreaterThan(5);
      for (const ev of plan.events) {
        expect(ev.groupTag).toBe(plan.groupTag);
        expect(ev.visibility).toBe('family_shared');
      }
    }
  });
});
