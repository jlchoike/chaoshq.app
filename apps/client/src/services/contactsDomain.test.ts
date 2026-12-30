import { describe, expect, it } from 'bun:test';
import {
  buildSuggestedPeople,
  filterContacts,
  isSavedContactName,
  normalizeContactDraft,
  normalizeContactRole,
} from './contactsDomain';
import type { HouseholdContact, HouseholdEvent } from '../types';

function makeContact(overrides: Partial<HouseholdContact>): HouseholdContact {
  return {
    id: 'c-1',
    ownerId: 'u-1',
    householdId: 'h-1',
    name: 'Grandma Linda',
    role: 'family',
    phone: '(555) 111-2222',
    email: '',
    notes: '',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('contactsDomain', () => {
  it('normalizes and bounds contact draft fields', () => {
    const clean = normalizeContactDraft({
      name: '  ' + 'A'.repeat(80) + '  ',
      role: 'unknown-role' as never,
      phone: '  (555) 123-4567  ',
      email: '  test@example.com ',
      notes: '  ' + 'N'.repeat(300),
    });

    expect(clean.name.length).toBe(60);
    expect(clean.role).toBe('other');
    expect(clean.phone).toBe('(555) 123-4567');
    expect(clean.email).toBe('test@example.com');
    expect(clean.notes.length).toBe(240);
  });

  it('normalizes valid contact roles case-insensitively', () => {
    expect(normalizeContactRole('Sitter')).toBe('sitter');
    expect(normalizeContactRole('CARPOOL')).toBe('carpool');
    expect(normalizeContactRole('invalid')).toBe('other');
  });

  it('prioritizes saved contacts over inferred people and deduplicates case-insensitively', () => {
    const contacts: HouseholdContact[] = [
      makeContact({ id: 'c-2', name: 'Maya', role: 'sitter' }),
      makeContact({ id: 'c-1', name: 'Grandma Linda', role: 'family' }),
    ];
    const events: Partial<HouseholdEvent>[] = [
      { planOwner: 'maya', participants: ['Leo', 'Grandma Linda'] },
    ];

    const suggested = buildSuggestedPeople({
      contacts,
      currentUserName: 'Jamie Doe',
      householdMembers: [{ uid: 'u-2', name: 'Alex Doe', email: 'alex@example.com', role: 'member' }],
      events: events as HouseholdEvent[],
    });

    expect(suggested.map((s) => s.name)).toEqual([
      'Grandma Linda',
      'Maya',
      'Jamie',
      'Alex',
      'Leo',
    ]);
    expect(suggested[0].isSavedContact).toBe(true);
    expect(suggested[0].role).toBe('family');
    expect(suggested[2].isSavedContact).toBe(false);
  });

  it('checks saved contact names case-insensitively', () => {
    const contacts = [makeContact({ name: 'Coach Sam', role: 'coach' })];
    expect(isSavedContactName('coach sam', contacts)).toBe(true);
    expect(isSavedContactName('  COACH SAM ', contacts)).toBe(true);
    expect(isSavedContactName('Uncle Bob', contacts)).toBe(false);
  });

  it('filters contacts by search query and role', () => {
    const contacts = [
      makeContact({ id: '1', name: 'Grandma Linda', role: 'family', notes: 'Thursday pickup' }),
      makeContact({ id: '2', name: 'Coach Sam', role: 'coach', email: 'sam@soccer.org' }),
      makeContact({ id: '3', name: 'Maya', role: 'sitter', phone: '555-9999' }),
    ];

    expect(filterContacts(contacts, '', 'all').map((c) => c.name)).toEqual([
      'Coach Sam',
      'Grandma Linda',
      'Maya',
    ]);
    expect(filterContacts(contacts, 'soccer', 'all').map((c) => c.name)).toEqual(['Coach Sam']);
    expect(filterContacts(contacts, '', 'sitter').map((c) => c.name)).toEqual(['Maya']);
    expect(filterContacts(contacts, 'pickup', 'family').map((c) => c.name)).toEqual(['Grandma Linda']);
    expect(filterContacts(contacts, 'pickup', 'coach')).toEqual([]);
  });
});
