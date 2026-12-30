import React, { useMemo, useState } from 'react';
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import type { ContactRole, HouseholdContact, HouseholdMemberInfo } from '../types';
import {
  CONTACT_ROLES,
  filterContacts,
  getContactRoleLabel,
  type ContactDraft,
} from '../services/contactsDomain';

interface ContactsModalProps {
  visible: boolean;
  contacts: HouseholdContact[];
  householdMembers?: HouseholdMemberInfo[];
  isSignedIn: boolean;
  initialDraftName?: string;
  onClose: () => void;
  onCreateContact: (draft: ContactDraft) => Promise<void>;
  onUpdateContact: (contactId: string, draft: ContactDraft) => Promise<void>;
  onDeleteContact: (contactId: string, contactName?: string) => Promise<void>;
}

const ROLE_COLORS: Record<ContactRole, { bg: string; border: string; text: string }> = {
  family: { bg: COLORS.sageBg, border: COLORS.sageBorder, text: COLORS.sage },
  sitter: { bg: COLORS.amberBg, border: COLORS.amberBorder, text: COLORS.amber },
  carpool: { bg: COLORS.slateBg, border: COLORS.slateBorder, text: COLORS.primary },
  coach: { bg: '#EFF6FF', border: '#BFDBFE', text: '#1D4ED8' },
  school: { bg: '#F5F3FF', border: '#DDD6FE', text: '#6D28D9' },
  neighbor: { bg: COLORS.slateBg, border: COLORS.slateBorder, text: COLORS.slate },
  other: { bg: COLORS.surfaceLow, border: COLORS.borderSubtle, text: COLORS.inkSecondary },
};

export const ContactsModal: React.FC<ContactsModalProps> = ({
  visible,
  contacts,
  householdMembers = [],
  isSignedIn,
  initialDraftName,
  onClose,
  onCreateContact,
  onUpdateContact,
  onDeleteContact,
}) => {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<ContactRole | 'all'>('all');
  const [showForm, setShowForm] = useState(Boolean(initialDraftName));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState(initialDraftName || '');
  const [role, setRole] = useState<ContactRole>('family');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  React.useEffect(() => {
    if (visible && initialDraftName) {
      setEditingId(null);
      setName(initialDraftName);
      setRole('family');
      setPhone('');
      setEmail('');
      setNotes('');
      setShowForm(true);
    }
  }, [visible, initialDraftName]);

  const filteredContacts = useMemo(
    () => filterContacts(contacts, search, roleFilter),
    [contacts, search, roleFilter]
  );

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setRole('family');
    setPhone('');
    setEmail('');
    setNotes('');
    setShowForm(false);
  };

  const openAddForm = () => {
    setEditingId(null);
    setName('');
    setRole('family');
    setPhone('');
    setEmail('');
    setNotes('');
    setConfirmDeleteId(null);
    setShowForm(true);
  };

  const openEditForm = (contact: HouseholdContact) => {
    setEditingId(contact.id);
    setName(contact.name);
    setRole(contact.role);
    setPhone(contact.phone);
    setEmail(contact.email);
    setNotes(contact.notes);
    setConfirmDeleteId(null);
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const draft: ContactDraft = {
        name: name.trim(),
        role,
        phone: phone.trim(),
        email: email.trim(),
        notes: notes.trim(),
      };
      if (editingId) {
        await onUpdateContact(editingId, draft);
      } else {
        await onCreateContact(draft);
      }
      resetForm();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (contact: HouseholdContact) => {
    if (busy) return;
    setBusy(true);
    try {
      await onDeleteContact(contact.id, contact.name);
      setConfirmDeleteId(null);
      if (editingId === contact.id) {
        resetForm();
      }
    } finally {
      setBusy(false);
    }
  };

  const openExternal = (url: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(url, '_self');
      return;
    }
    void Linking.openURL(url);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <View style={styles.headerIcon}>
                <Ionicons name="people" size={18} color={COLORS.primary} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.title}>Household Contacts</Text>
                <Text style={styles.subtitle} numberOfLines={1}>
                  {householdMembers.length > 1
                    ? `Shared with your household (${householdMembers.length} members)`
                    : 'Quick-pick people for plans, carpools & reminders'}
                </Text>
              </View>
            </View>
            <Pressable
              style={styles.closeBtn}
              onPress={onClose}
              accessibilityLabel="Close contacts"
            >
              <Ionicons name="close" size={18} color={COLORS.inkSecondary} />
            </Pressable>
          </View>

          {!isSignedIn && (
            <View style={styles.previewNotice}>
              <Ionicons name="information-circle-outline" size={15} color={COLORS.primary} />
              <Text style={styles.previewNoticeText}>
                Preview contacts shown. Sign in with Google to save your own household contacts.
              </Text>
            </View>
          )}

          <ScrollView style={styles.scrollBody} contentContainerStyle={styles.bodyContent}>
            {showForm ? (
              <View style={styles.formCard}>
                <View style={styles.formHeader}>
                  <Text style={styles.formTitle}>
                    {editingId ? 'Edit Contact' : 'New Contact'}
                  </Text>
                  <Pressable onPress={resetForm}>
                    <Text style={styles.cancelLink}>Cancel</Text>
                  </Pressable>
                </View>

                <Text style={styles.fieldLabel}>Name *</Text>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder="e.g., Grandma Linda, Maya, Coach Sam"
                  maxLength={60}
                  autoFocus
                />

                <Text style={styles.fieldLabel}>Role / Tag</Text>
                <View style={styles.pillRow}>
                  {CONTACT_ROLES.map((item) => {
                    const active = role === item.id;
                    return (
                      <Pressable
                        key={item.id}
                        style={[styles.rolePill, active && styles.rolePillActive]}
                        onPress={() => setRole(item.id)}
                      >
                        <Ionicons
                          name={item.icon as keyof typeof Ionicons.glyphMap}
                          size={12}
                          color={active ? '#FFFFFF' : COLORS.inkSecondary}
                        />
                        <Text style={[styles.rolePillText, active && styles.rolePillTextActive]}>
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.twoCol}>
                  <View style={{ flex: 1, minWidth: 140 }}>
                    <Text style={styles.fieldLabel}>Phone (optional)</Text>
                    <TextInput
                      style={styles.input}
                      value={phone}
                      onChangeText={setPhone}
                      placeholder="(555) 123-4567"
                      keyboardType="phone-pad"
                      maxLength={32}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 140 }}>
                    <Text style={styles.fieldLabel}>Email (optional)</Text>
                    <TextInput
                      style={styles.input}
                      value={email}
                      onChangeText={setEmail}
                      placeholder="name@example.com"
                      keyboardType="email-address"
                      autoCapitalize="none"
                      maxLength={120}
                    />
                  </View>
                </View>

                <Text style={styles.fieldLabel}>Notes (optional)</Text>
                <TextInput
                  style={[styles.input, { minHeight: 54 }]}
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="e.g., Drives blue Odyssey, available Thu pickups"
                  multiline
                  maxLength={240}
                />

                <View style={styles.formFooter}>
                  <Pressable style={styles.secondaryBtn} onPress={resetForm} disabled={busy}>
                    <Text style={styles.secondaryBtnText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.primaryBtn, (!name.trim() || busy) && styles.disabledBtn]}
                    onPress={() => void handleSave()}
                    disabled={!name.trim() || busy}
                  >
                    <Ionicons name="checkmark" size={15} color="#FFFFFF" />
                    <Text style={styles.primaryBtnText}>
                      {busy ? 'Saving...' : editingId ? 'Save Changes' : 'Save Contact'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={styles.toolbar}>
                <View style={styles.searchWrap}>
                  <Ionicons name="search-outline" size={15} color={COLORS.inkMuted} />
                  <TextInput
                    style={styles.searchInput}
                    value={search}
                    onChangeText={setSearch}
                    placeholder="Search name, role, phone, notes..."
                    placeholderTextColor={COLORS.inkMuted}
                  />
                  {search.length > 0 && (
                    <Pressable onPress={() => setSearch('')}>
                      <Ionicons name="close-circle" size={15} color={COLORS.inkMuted} />
                    </Pressable>
                  )}
                </View>
                <Pressable style={styles.primaryBtn} onPress={openAddForm}>
                  <Ionicons name="person-add-outline" size={14} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>Add Contact</Text>
                </Pressable>
              </View>
            )}

            {/* Role Filter Bar */}
            {!showForm && contacts.length > 0 && (
              <View style={styles.pillRow}>
                <Pressable
                  style={[styles.filterPill, roleFilter === 'all' && styles.filterPillActive]}
                  onPress={() => setRoleFilter('all')}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      roleFilter === 'all' && styles.filterPillTextActive,
                    ]}
                  >
                    All ({contacts.length})
                  </Text>
                </Pressable>
                {CONTACT_ROLES.map((item) => {
                  const count = contacts.filter((c) => c.role === item.id).length;
                  if (count === 0) return null;
                  const active = roleFilter === item.id;
                  return (
                    <Pressable
                      key={`filter-${item.id}`}
                      style={[styles.filterPill, active && styles.filterPillActive]}
                      onPress={() => setRoleFilter(active ? 'all' : item.id)}
                    >
                      <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                        {item.label} ({count})
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {/* Contact List */}
            {filteredContacts.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons name="people-outline" size={28} color={COLORS.inkMuted} />
                <Text style={styles.emptyTitle}>
                  {contacts.length === 0 ? 'No saved contacts yet' : 'No matching contacts'}
                </Text>
                <Text style={styles.emptyDesc}>
                  {contacts.length === 0
                    ? 'Save grandparents, sitters, coaches, or carpool parents so you can add them to any plan with one tap.'
                    : 'Try clearing your search or role filter.'}
                </Text>
                {contacts.length === 0 && !showForm && (
                  <Pressable style={[styles.primaryBtn, { marginTop: 8 }]} onPress={openAddForm}>
                    <Ionicons name="person-add-outline" size={14} color="#FFFFFF" />
                    <Text style={styles.primaryBtnText}>Add Your First Contact</Text>
                  </Pressable>
                )}
              </View>
            ) : (
              <View style={styles.listWrap}>
                {filteredContacts.map((contact) => {
                  const badge = ROLE_COLORS[contact.role] || ROLE_COLORS.other;
                  const initial = (contact.name[0] || '?').toUpperCase();
                  const isConfirming = confirmDeleteId === contact.id;
                  return (
                    <View key={contact.id} style={styles.contactCard}>
                      <View style={styles.contactTop}>
                        <View style={styles.avatar}>
                          <Text style={styles.avatarText}>{initial}</Text>
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <Text style={styles.contactName}>{contact.name}</Text>
                            <View
                              style={[
                                styles.roleBadge,
                                { backgroundColor: badge.bg, borderColor: badge.border },
                              ]}
                            >
                              <Text style={[styles.roleBadgeText, { color: badge.text }]}>
                                {getContactRoleLabel(contact.role)}
                              </Text>
                            </View>
                          </View>
                          {(contact.phone || contact.email) ? (
                            <View style={styles.contactLinksRow}>
                              {contact.phone ? (
                                <>
                                  <Pressable
                                    style={styles.quickActionPill}
                                    onPress={() => openExternal(`sms:${contact.phone.replace(/[^\d+]/g, '')}`)}
                                  >
                                    <Ionicons name="chatbubble-outline" size={11} color={COLORS.primary} />
                                    <Text style={styles.quickActionText}>{contact.phone}</Text>
                                  </Pressable>
                                  <Pressable
                                    style={styles.quickActionPill}
                                    onPress={() => openExternal(`tel:${contact.phone.replace(/[^\d+]/g, '')}`)}
                                  >
                                    <Ionicons name="call-outline" size={11} color={COLORS.sage} />
                                    <Text style={[styles.quickActionText, { color: COLORS.sage }]}>Call</Text>
                                  </Pressable>
                                </>
                              ) : null}
                              {contact.email ? (
                                <Pressable
                                  style={styles.quickActionPill}
                                  onPress={() => openExternal(`mailto:${contact.email}`)}
                                >
                                  <Ionicons name="mail-outline" size={11} color={COLORS.slate} />
                                  <Text style={[styles.quickActionText, { color: COLORS.slate }]}>
                                    {contact.email}
                                  </Text>
                                </Pressable>
                              ) : null}
                            </View>
                          ) : null}
                          {contact.notes ? (
                            <Text style={styles.contactNotes}>{contact.notes}</Text>
                          ) : null}
                        </View>
                        <View style={styles.cardActions}>
                          <Pressable
                            style={styles.iconBtn}
                            onPress={() => openEditForm(contact)}
                            accessibilityLabel={`Edit ${contact.name}`}
                          >
                            <Ionicons name="create-outline" size={16} color={COLORS.inkSecondary} />
                          </Pressable>
                          <Pressable
                            style={styles.iconBtn}
                            onPress={() =>
                              setConfirmDeleteId(isConfirming ? null : contact.id)
                            }
                            accessibilityLabel={`Remove ${contact.name}`}
                          >
                            <Ionicons name="trash-outline" size={15} color={COLORS.error} />
                          </Pressable>
                        </View>
                      </View>
                      {isConfirming && (
                        <View style={styles.confirmRow}>
                          <Text style={styles.confirmText}>
                            Remove {contact.name} from Contacts?
                          </Text>
                          <View style={{ flexDirection: 'row', gap: 6 }}>
                            <Pressable
                              style={styles.miniBtn}
                              onPress={() => setConfirmDeleteId(null)}
                            >
                              <Text style={styles.miniBtnText}>Cancel</Text>
                            </Pressable>
                            <Pressable
                              style={[styles.dangerMiniBtn, busy && styles.disabledBtn]}
                              onPress={() => void handleDelete(contact)}
                              disabled={busy}
                            >
                              <Text style={styles.dangerMiniBtnText}>Remove</Text>
                            </Pressable>
                          </View>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '88%',
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: COLORS.borderSubtle,
    backgroundColor: COLORS.surfaceLow,
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: COLORS.slateBg,
    borderWidth: 1,
    borderColor: COLORS.slateBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.inkSecondary,
    marginTop: 1,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 9,
    backgroundColor: COLORS.slateBg,
    borderBottomWidth: 1,
    borderColor: COLORS.slateBorder,
  },
  previewNoticeText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.primary,
    lineHeight: 16,
  },
  scrollBody: {
    flexGrow: 0,
  },
  bodyContent: {
    padding: 16,
    gap: 12,
  },
  toolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  searchWrap: {
    flex: 1,
    minWidth: 180,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: COLORS.inkPrimary,
    padding: 0,
  },
  formCard: {
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  formHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  formTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  cancelLink: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.inkSecondary,
    marginTop: 4,
  },
  input: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: COLORS.inkPrimary,
  },
  twoCol: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  rolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    backgroundColor: COLORS.surface,
  },
  rolePillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  rolePillText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
  rolePillTextActive: {
    color: '#FFFFFF',
  },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    backgroundColor: COLORS.surfaceLow,
  },
  filterPillActive: {
    backgroundColor: COLORS.slateBg,
    borderColor: COLORS.slateBorder,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
  filterPillTextActive: {
    color: COLORS.primary,
  },
  formFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 6,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
  },
  secondaryBtnText: {
    color: COLORS.inkPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  disabledBtn: {
    opacity: 0.5,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 28,
    paddingHorizontal: 16,
    gap: 6,
    backgroundColor: COLORS.surfaceLow,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  emptyDesc: {
    fontSize: 12,
    color: COLORS.inkSecondary,
    textAlign: 'center',
    lineHeight: 17,
    maxWidth: 340,
  },
  listWrap: {
    gap: 8,
  },
  contactCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  contactTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.slateBg,
    borderWidth: 1,
    borderColor: COLORS.slateBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primary,
  },
  contactName: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  roleBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  roleBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  contactLinksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 5,
  },
  quickActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  quickActionText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.primary,
  },
  contactNotes: {
    fontSize: 12,
    color: COLORS.inkSecondary,
    marginTop: 4,
    lineHeight: 16,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  iconBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  confirmText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.error,
    flex: 1,
  },
  miniBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  miniBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
  dangerMiniBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: COLORS.error,
  },
  dangerMiniBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
