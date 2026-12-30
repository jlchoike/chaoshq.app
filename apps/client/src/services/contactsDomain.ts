import type {
  ContactRole,
  HouseholdContact,
  HouseholdEvent,
  HouseholdMemberInfo,
} from '../types';

export interface ContactRoleMeta {
  id: ContactRole;
  label: string;
  icon: string;
}

export const CONTACT_ROLES: ContactRoleMeta[] = [
  { id: 'family', label: 'Family', icon: 'heart-outline' },
  { id: 'sitter', label: 'Sitter', icon: 'home-outline' },
  { id: 'carpool', label: 'Carpool', icon: 'car-outline' },
  { id: 'coach', label: 'Coach', icon: 'trophy-outline' },
  { id: 'school', label: 'School', icon: 'school-outline' },
  { id: 'neighbor', label: 'Neighbor', icon: 'people-outline' },
  { id: 'other', label: 'Other', icon: 'person-outline' },
];

const VALID_ROLES = new Set<ContactRole>(CONTACT_ROLES.map((r) => r.id));

export function getContactRoleLabel(role: ContactRole): string {
  return CONTACT_ROLES.find((r) => r.id === role)?.label || 'Other';
}

export function normalizeContactRole(raw?: string): ContactRole {
  const cleaned = (raw || '').trim().toLowerCase() as ContactRole;
  return VALID_ROLES.has(cleaned) ? cleaned : 'other';
}

export interface ContactDraft {
  name: string;
  role: ContactRole;
  phone?: string;
  email?: string;
  notes?: string;
}

export interface NormalizedContactDraft {
  name: string;
  role: ContactRole;
  phone: string;
  email: string;
  notes: string;
}

export function normalizeContactDraft(draft: ContactDraft): NormalizedContactDraft {
  return {
    name: (draft.name || '').trim().slice(0, 60),
    role: normalizeContactRole(draft.role),
    phone: (draft.phone || '').trim().slice(0, 32),
    email: (draft.email || '').trim().slice(0, 120),
    notes: (draft.notes || '').trim().slice(0, 240),
  };
}

export function sortContacts(contacts: HouseholdContact[]): HouseholdContact[] {
  return [...contacts].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

export function isSavedContactName(name: string, contacts: HouseholdContact[]): boolean {
  const key = name.trim().toLowerCase();
  if (!key) return false;
  return contacts.some((c) => c.name.trim().toLowerCase() === key);
}

export interface SuggestedPerson {
  name: string;
  role?: ContactRole;
  isSavedContact: boolean;
  contactId?: string;
}

/**
 * Builds the deduplicated list of quick-pick people for Plan Owner, Participants,
 * Logistics Chips, and Reminders. Saved household contacts appear first so users
 * can manage and curate their frequent helpers, followed by household members
 * and names inferred from existing plans.
 */
export function buildSuggestedPeople(params: {
  contacts: HouseholdContact[];
  householdMembers?: HouseholdMemberInfo[];
  events?: HouseholdEvent[];
  currentUserName?: string;
}): SuggestedPerson[] {
  const seen = new Set<string>();
  const result: SuggestedPerson[] = [];

  const pushPerson = (entry: SuggestedPerson) => {
    const cleaned = entry.name.trim().slice(0, 60);
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push({ ...entry, name: cleaned });
  };

  for (const contact of sortContacts(params.contacts || [])) {
    pushPerson({
      name: contact.name,
      role: contact.role,
      isSavedContact: true,
      contactId: contact.id,
    });
  }

  let inferredCount = 0;
  const maxInferred = 10;
  const pushInferred = (raw?: string) => {
    if (inferredCount >= maxInferred) return;
    const cleaned = (raw || '').trim().slice(0, 60);
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push({ name: cleaned, isSavedContact: false });
    inferredCount += 1;
  };

  if (params.currentUserName) {
    pushInferred(params.currentUserName.split(' ')[0]);
  }
  for (const m of params.householdMembers || []) {
    pushInferred(m.name ? m.name.split(' ')[0] : m.email.split('@')[0]);
  }
  for (const ev of params.events || []) {
    if (ev.planOwner) pushInferred(ev.planOwner);
    for (const p of ev.participants || []) pushInferred(p);
  }

  return result;
}

export function filterContacts(
  contacts: HouseholdContact[],
  search: string,
  roleFilter: ContactRole | 'all'
): HouseholdContact[] {
  const q = search.trim().toLowerCase();
  return sortContacts(contacts).filter((c) => {
    if (roleFilter !== 'all' && c.role !== roleFilter) return false;
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.role.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      c.notes.toLowerCase().includes(q)
    );
  });
}
