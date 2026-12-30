package store

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"strings"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/iterator"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
)

const MaxHouseholdMembers = 6

var (
	ErrHouseholdNotFound = errors.New("household invite not found")
	ErrHouseholdFull     = errors.New("household has reached the 6-member limit")
	ErrMagicLinkNotFound = errors.New("share link not found")
)

// HouseholdStore abstracts persistence behind a narrow domain interface so HTTP
// handlers never couple to Firestore iterators or gRPC status codes and can be
// tested deterministically in memory.
type HouseholdStore interface {
	GetReminderPrefs(ctx context.Context, ownerID, defaultTZ string) (models.ReminderPreferences, error)
	SaveReminderPrefs(ctx context.Context, prefs models.ReminderPreferences) error
	ListEvents(ctx context.Context, ownerID string) ([]models.HouseholdEvent, error)
	ListTasks(ctx context.Context, ownerID string) ([]models.HouseholdTask, error)
	ListTriageDiffs(ctx context.Context, ownerID string) ([]models.TriageDiff, error)
	CreateTriageDiff(ctx context.Context, diff models.TriageDiff) (string, error)
	ResolveTriageDiff(ctx context.Context, ownerID, diffID, resolution, resolvedAt string) error
	ListAllReminderPrefs(ctx context.Context, limit int) ([]models.ReminderPreferences, error)
	CreateNudgeIfNotExists(ctx context.Context, nudge models.SyncNudgeRecord) (bool, error)

	// Multi-member households & Email-to-Inbox
	GetOrCreateHousehold(ctx context.Context, uid, name, email, nowISO string) (models.Household, error)
	JoinHouseholdByInvite(ctx context.Context, inviteCode, uid, name, email, nowISO string) (models.Household, error)
	TransferHouseholdOwnership(ctx context.Context, actorUID, targetUID, nowISO string) (models.Household, error)
	FindHouseholdByEmailAlias(ctx context.Context, alias string) (models.Household, error)

	// Phase 2 Zero-Login Magic Links
	CreateMagicLink(ctx context.Context, link models.MagicLink) error
	ListMagicLinks(ctx context.Context, ownerID string) ([]models.MagicLink, error)
	GetMagicLink(ctx context.Context, token string) (models.MagicLink, error)
	UpdateMagicLinkPermission(ctx context.Context, token, actorUID, permission string) (models.MagicLink, error)
	UpdateEventChips(ctx context.Context, ownerID, eventID string, chips []models.LogisticsChip, updatedAt string) error
	UpdateEventRiders(ctx context.Context, ownerID, eventID string, riders []models.RiderStatus, updatedAt string) error
	CreateEvent(ctx context.Context, ev models.HouseholdEvent) (string, error)

	// Shared Carpool Groups & Co-Organizers
	FollowSharedGroup(ctx context.Context, link models.MagicLink, uid, name, email, nowISO string) (models.SharedGroup, error)
	UnfollowSharedGroup(ctx context.Context, token, uid, nowISO string) error
	ListUserSharedGroups(ctx context.Context, uid string) ([]models.SharedGroup, error)
	GetSharedGroup(ctx context.Context, token string) (models.SharedGroup, error)
	SetSharedGroupCoOrganizer(ctx context.Context, token, actorUID, targetUID string, promote bool, nowISO string) (models.SharedGroup, error)
	TransferSharedGroupOwnership(ctx context.Context, token, actorUID, targetUID, nowISO string) (models.SharedGroup, error)
	RecordSharedGroupInvites(ctx context.Context, link models.MagicLink, records []models.SharedInviteRecord, nowISO string) (models.SharedGroup, error)

	// Web Push Subscriptions
	SavePushSubscription(ctx context.Context, sub models.PushSubscriptionRecord) error
	GetPushSubscription(ctx context.Context, ownerID string) (models.PushSubscriptionRecord, error)
}

type FirestoreStore struct {
	client *firestore.Client
}

func NewFirestoreStore(client *firestore.Client) *FirestoreStore {
	return &FirestoreStore{client: client}
}

func DefaultReminderPrefs(ownerID, defaultTZ string) models.ReminderPreferences {
	if defaultTZ == "" {
		defaultTZ = "America/Detroit"
	}
	return models.ReminderPreferences{
		ID:                   ownerID,
		OwnerID:              ownerID,
		Timezone:             defaultTZ,
		QuietStart:           "21:30",
		QuietEnd:             "06:30",
		MorningDigestTime:    "07:15",
		LeadMinutes:          30,
		LogisticsNudges:      true,
		TriageSummaryEnabled: true,
	}
}

func (s *FirestoreStore) GetReminderPrefs(ctx context.Context, ownerID, defaultTZ string) (models.ReminderPreferences, error) {
	defaults := DefaultReminderPrefs(ownerID, defaultTZ)
	if s.client == nil {
		return defaults, errors.New("firestore client is nil")
	}
	snap, err := s.client.Collection("reminder_prefs").Doc(ownerID).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return defaults, nil
		}
		return defaults, err
	}
	prefs := defaults
	if err := snap.DataTo(&prefs); err != nil {
		return defaults, err
	}
	prefs.ID = snap.Ref.ID
	return prefs, nil
}

func (s *FirestoreStore) SaveReminderPrefs(ctx context.Context, prefs models.ReminderPreferences) error {
	if s.client == nil {
		return errors.New("firestore client is nil")
	}
	_, err := s.client.Collection("reminder_prefs").Doc(prefs.OwnerID).Set(ctx, prefs)
	return err
}

func (s *FirestoreStore) ListEvents(ctx context.Context, ownerID string) ([]models.HouseholdEvent, error) {
	if s.client == nil {
		return nil, errors.New("firestore client is nil")
	}
	iter := s.client.Collection("events").Where("ownerId", "==", ownerID).Documents(ctx)
	defer iter.Stop()

	events := make([]models.HouseholdEvent, 0)
	for {
		doc, err := iter.Next()
		if err == iterator.Done {
			return events, nil
		}
		if err != nil {
			return nil, err
		}
		var ev models.HouseholdEvent
		if err := doc.DataTo(&ev); err != nil {
			return nil, err
		}
		ev.ID = doc.Ref.ID
		events = append(events, ev)
	}
}

func (s *FirestoreStore) ListTasks(ctx context.Context, ownerID string) ([]models.HouseholdTask, error) {
	if s.client == nil {
		return nil, errors.New("firestore client is nil")
	}
	iter := s.client.Collection("tasks").Where("ownerId", "==", ownerID).Documents(ctx)
	defer iter.Stop()

	tasks := make([]models.HouseholdTask, 0)
	for {
		doc, err := iter.Next()
		if err == iterator.Done {
			return tasks, nil
		}
		if err != nil {
			return nil, err
		}
		var t models.HouseholdTask
		if err := doc.DataTo(&t); err != nil {
			return nil, err
		}
		t.ID = doc.Ref.ID
		tasks = append(tasks, t)
	}
}

func (s *FirestoreStore) ListTriageDiffs(ctx context.Context, ownerID string) ([]models.TriageDiff, error) {
	if s.client == nil {
		return nil, errors.New("firestore client is nil")
	}
	iter := s.client.Collection("triage_diffs").Where("ownerId", "==", ownerID).Documents(ctx)
	defer iter.Stop()

	diffs := make([]models.TriageDiff, 0)
	for {
		doc, err := iter.Next()
		if err == iterator.Done {
			return diffs, nil
		}
		if err != nil {
			return nil, err
		}
		var d models.TriageDiff
		if err := doc.DataTo(&d); err != nil {
			return nil, err
		}
		d.ID = doc.Ref.ID
		diffs = append(diffs, d)
	}
}

func (s *FirestoreStore) CreateTriageDiff(ctx context.Context, diff models.TriageDiff) (string, error) {
	if s.client == nil {
		return "", errors.New("firestore client is nil")
	}
	ref, _, err := s.client.Collection("triage_diffs").Add(ctx, diff)
	if err != nil {
		return "", err
	}
	return ref.ID, nil
}

func (s *FirestoreStore) ResolveTriageDiff(ctx context.Context, ownerID, diffID, resolution, resolvedAt string) error {
	if s.client == nil {
		return errors.New("firestore client is nil")
	}
	ref := s.client.Collection("triage_diffs").Doc(diffID)
	snap, err := ref.Get(ctx)
	if err != nil {
		return err
	}
	var existing models.TriageDiff
	if err := snap.DataTo(&existing); err != nil {
		return err
	}
	if existing.OwnerID != ownerID {
		return errors.New("forbidden")
	}
	_, err = ref.Update(ctx, []firestore.Update{
		{Path: "status", Value: resolution},
		{Path: "resolvedAt", Value: resolvedAt},
	})
	return err
}

func (s *FirestoreStore) ListAllReminderPrefs(ctx context.Context, limit int) ([]models.ReminderPreferences, error) {
	if s.client == nil {
		return nil, errors.New("firestore client is nil")
	}
	if limit <= 0 {
		limit = 50
	}
	iter := s.client.Collection("reminder_prefs").Limit(limit).Documents(ctx)
	defer iter.Stop()

	list := make([]models.ReminderPreferences, 0)
	for {
		doc, err := iter.Next()
		if err == iterator.Done {
			return list, nil
		}
		if err != nil {
			return nil, err
		}
		var p models.ReminderPreferences
		if err := doc.DataTo(&p); err != nil {
			return nil, err
		}
		p.ID = doc.Ref.ID
		list = append(list, p)
	}
}

// CreateNudgeIfNotExists persists a deterministic nudge ID (<trigger>_<YYYY-MM-DD>)
// using Firestore Create and ignores codes.AlreadyExists for strict idempotency.
func (s *FirestoreStore) CreateNudgeIfNotExists(ctx context.Context, nudge models.SyncNudgeRecord) (bool, error) {
	if s.client == nil {
		return false, errors.New("firestore client is nil")
	}
	docID := nudge.OwnerID + "_" + nudge.ID
	_, err := s.client.Collection("sync_nudges").Doc(docID).Create(ctx, nudge)
	if err != nil {
		if status.Code(err) == codes.AlreadyExists {
			return false, nil
		}
		return false, err
	}
	return true, nil
}

func randomHexToken(numBytes int) string {
	b := make([]byte, numBytes)
	if _, err := rand.Read(b); err != nil {
		return "chaoshq00000000"
	}
	return hex.EncodeToString(b)
}

func (s *FirestoreStore) GetOrCreateHousehold(ctx context.Context, uid, name, email, nowISO string) (models.Household, error) {
	if s.client == nil {
		return models.Household{}, errors.New("firestore client is nil")
	}
	// First check if user is already a member of any household
	iter := s.client.Collection("households").Where("memberUids", "array-contains", uid).Limit(1).Documents(ctx)
	defer iter.Stop()
	if doc, err := iter.Next(); err == nil {
		var h models.Household
		if err := doc.DataTo(&h); err == nil {
			h.ID = doc.Ref.ID
			return h, nil
		}
	}

	displayName := strings.TrimSpace(name)
	if displayName == "" {
		displayName = "Family Admin"
	}
	firstName := strings.Fields(displayName)[0]
	household := models.Household{
		ID:         uid,
		Name:       firstName + "'s Household",
		OwnerID:    uid,
		MemberUIDs: []string{uid},
		Members: []models.HouseholdMember{
			{UID: uid, Name: displayName, Email: email, Role: "owner", JoinedAt: nowISO},
		},
		InviteCode: randomHexToken(5),
		EmailAlias: "fam" + randomHexToken(4),
		CreatedAt:  nowISO,
		UpdatedAt:  nowISO,
	}
	if _, err := s.client.Collection("households").Doc(uid).Set(ctx, household); err != nil {
		return models.Household{}, err
	}
	return household, nil
}

func (s *FirestoreStore) JoinHouseholdByInvite(ctx context.Context, inviteCode, uid, name, email, nowISO string) (models.Household, error) {
	if s.client == nil {
		return models.Household{}, errors.New("firestore client is nil")
	}
	code := strings.ToLower(strings.TrimSpace(inviteCode))
	if code == "" {
		return models.Household{}, ErrHouseholdNotFound
	}
	iter := s.client.Collection("households").Where("inviteCode", "==", code).Limit(1).Documents(ctx)
	defer iter.Stop()
	doc, err := iter.Next()
	if err == iterator.Done {
		return models.Household{}, ErrHouseholdNotFound
	}
	if err != nil {
		return models.Household{}, err
	}
	var h models.Household
	if err := doc.DataTo(&h); err != nil {
		return models.Household{}, err
	}
	h.ID = doc.Ref.ID
	for _, existing := range h.MemberUIDs {
		if existing == uid {
			return h, nil
		}
	}
	if len(h.MemberUIDs) >= MaxHouseholdMembers {
		return models.Household{}, ErrHouseholdFull
	}
	displayName := strings.TrimSpace(name)
	if displayName == "" {
		displayName = "Family Member"
	}
	h.MemberUIDs = append(h.MemberUIDs, uid)
	h.Members = append(h.Members, models.HouseholdMember{
		UID:      uid,
		Name:     displayName,
		Email:    email,
		Role:     "member",
		JoinedAt: nowISO,
	})
	h.UpdatedAt = nowISO
	if _, err := doc.Ref.Set(ctx, h); err != nil {
		return models.Household{}, err
	}
	return h, nil
}

func (s *FirestoreStore) TransferHouseholdOwnership(ctx context.Context, actorUID, targetUID, nowISO string) (models.Household, error) {
	if s.client == nil {
		return models.Household{}, errors.New("firestore client is nil")
	}
	iter := s.client.Collection("households").Where("memberUids", "array-contains", actorUID).Limit(1).Documents(ctx)
	defer iter.Stop()
	doc, err := iter.Next()
	if err == iterator.Done {
		return models.Household{}, ErrHouseholdNotFound
	}
	if err != nil {
		return models.Household{}, err
	}
	var h models.Household
	if err := doc.DataTo(&h); err != nil {
		return models.Household{}, err
	}
	h.ID = doc.Ref.ID
	if h.OwnerID != actorUID {
		return models.Household{}, errors.New("forbidden: only the household owner can transfer ownership")
	}
	if targetUID == "" || targetUID == actorUID {
		return models.Household{}, errors.New("select another household member to transfer ownership to")
	}
	isMember := false
	for _, id := range h.MemberUIDs {
		if id == targetUID {
			isMember = true
			break
		}
	}
	if !isMember {
		return models.Household{}, errors.New("target user must be a current household member")
	}
	h.OwnerID = targetUID
	for i := range h.Members {
		if h.Members[i].UID == targetUID {
			h.Members[i].Role = "owner"
		} else if h.Members[i].UID == actorUID {
			h.Members[i].Role = "member"
		}
	}
	h.UpdatedAt = nowISO
	if _, err := doc.Ref.Set(ctx, h); err != nil {
		return models.Household{}, err
	}
	return h, nil
}

func (s *FirestoreStore) FindHouseholdByEmailAlias(ctx context.Context, alias string) (models.Household, error) {
	if s.client == nil {
		return models.Household{}, errors.New("firestore client is nil")
	}
	clean := strings.ToLower(strings.TrimSpace(alias))
	if clean == "" {
		return models.Household{}, ErrHouseholdNotFound
	}
	iter := s.client.Collection("households").Where("emailAlias", "==", clean).Limit(1).Documents(ctx)
	defer iter.Stop()
	doc, err := iter.Next()
	if err == iterator.Done {
		return models.Household{}, ErrHouseholdNotFound
	}
	if err != nil {
		return models.Household{}, err
	}
	var h models.Household
	if err := doc.DataTo(&h); err != nil {
		return models.Household{}, err
	}
	h.ID = doc.Ref.ID
	return h, nil
}

func (s *FirestoreStore) CreateMagicLink(ctx context.Context, link models.MagicLink) error {
	if s.client == nil {
		return errors.New("firestore client is nil")
	}
	_, err := s.client.Collection("magic_links").Doc(link.Token).Set(ctx, link)
	return err
}

func (s *FirestoreStore) ListMagicLinks(ctx context.Context, ownerID string) ([]models.MagicLink, error) {
	if s.client == nil {
		return nil, errors.New("firestore client is nil")
	}
	iter := s.client.Collection("magic_links").Where("ownerId", "==", ownerID).Documents(ctx)
	defer iter.Stop()
	out := make([]models.MagicLink, 0)
	for {
		doc, err := iter.Next()
		if err == iterator.Done {
			return out, nil
		}
		if err != nil {
			return nil, err
		}
		var ml models.MagicLink
		if err := doc.DataTo(&ml); err != nil {
			return nil, err
		}
		if ml.Token == "" {
			ml.Token = doc.Ref.ID
		}
		out = append(out, ml)
	}
}

func (s *FirestoreStore) GetMagicLink(ctx context.Context, token string) (models.MagicLink, error) {
	if s.client == nil {
		return models.MagicLink{}, errors.New("firestore client is nil")
	}
	snap, err := s.client.Collection("magic_links").Doc(strings.TrimSpace(token)).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return models.MagicLink{}, ErrMagicLinkNotFound
		}
		return models.MagicLink{}, err
	}
	var ml models.MagicLink
	if err := snap.DataTo(&ml); err != nil {
		return models.MagicLink{}, err
	}
	ml.Token = snap.Ref.ID
	return ml, nil
}

func (s *FirestoreStore) UpdateMagicLinkPermission(ctx context.Context, token, actorUID, permission string) (models.MagicLink, error) {
	if s.client == nil {
		return models.MagicLink{}, errors.New("firestore client is nil")
	}
	trimmedToken := strings.TrimSpace(token)
	ml, err := s.GetMagicLink(ctx, trimmedToken)
	if err != nil {
		return models.MagicLink{}, err
	}
	allowed := ml.OwnerID == actorUID
	if !allowed {
		if g, gErr := s.GetSharedGroup(ctx, trimmedToken); gErr == nil {
			for _, id := range g.AdminUIDs {
				if id == actorUID {
					allowed = true
					break
				}
			}
		}
	}
	if !allowed {
		return models.MagicLink{}, errors.New("forbidden: only the organizer or a co-organizer can change link access")
	}
	ml.Permission = permission
	if _, err := s.client.Collection("magic_links").Doc(trimmedToken).Set(ctx, ml); err != nil {
		return models.MagicLink{}, err
	}
	if g, gErr := s.GetSharedGroup(ctx, trimmedToken); gErr == nil {
		g.Permission = permission
		_, _ = s.client.Collection("shared_groups").Doc(trimmedToken).Set(ctx, g)
	}
	return ml, nil
}

func (s *FirestoreStore) UpdateEventChips(ctx context.Context, ownerID, eventID string, chips []models.LogisticsChip, updatedAt string) error {
	if s.client == nil {
		return errors.New("firestore client is nil")
	}
	ref := s.client.Collection("events").Doc(eventID)
	snap, err := ref.Get(ctx)
	if err != nil {
		return err
	}
	var ev models.HouseholdEvent
	if err := snap.DataTo(&ev); err != nil {
		return err
	}
	if ev.OwnerID != ownerID {
		return errors.New("event owner mismatch")
	}
	_, err = ref.Update(ctx, []firestore.Update{
		{Path: "logisticsChips", Value: chips},
		{Path: "updatedAt", Value: updatedAt},
	})
	return err
}

func (s *FirestoreStore) UpdateEventRiders(ctx context.Context, ownerID, eventID string, riders []models.RiderStatus, updatedAt string) error {
	if s.client == nil {
		return errors.New("firestore client is nil")
	}
	ref := s.client.Collection("events").Doc(eventID)
	snap, err := ref.Get(ctx)
	if err != nil {
		return err
	}
	var ev models.HouseholdEvent
	if err := snap.DataTo(&ev); err != nil {
		return err
	}
	if ev.OwnerID != ownerID {
		return errors.New("event owner mismatch")
	}
	_, err = ref.Update(ctx, []firestore.Update{
		{Path: "riders", Value: riders},
		{Path: "updatedAt", Value: updatedAt},
	})
	return err
}

func (s *FirestoreStore) SavePushSubscription(ctx context.Context, sub models.PushSubscriptionRecord) error {
	if s.client == nil {
		return errors.New("firestore client is nil")
	}
	_, err := s.client.Collection("push_subscriptions").Doc(sub.OwnerID).Set(ctx, sub)
	return err
}

func (s *FirestoreStore) CreateEvent(ctx context.Context, ev models.HouseholdEvent) (string, error) {
	if s.client == nil {
		return "", errors.New("firestore client is nil")
	}
	ref, _, err := s.client.Collection("events").Add(ctx, ev)
	if err != nil {
		return "", err
	}
	return ref.ID, nil
}

func (s *FirestoreStore) GetSharedGroup(ctx context.Context, token string) (models.SharedGroup, error) {
	if s.client == nil {
		return models.SharedGroup{}, errors.New("firestore client is nil")
	}
	snap, err := s.client.Collection("shared_groups").Doc(strings.TrimSpace(token)).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return models.SharedGroup{}, ErrMagicLinkNotFound
		}
		return models.SharedGroup{}, err
	}
	var g models.SharedGroup
	if err := snap.DataTo(&g); err != nil {
		return models.SharedGroup{}, err
	}
	if g.Token == "" {
		g.Token = snap.Ref.ID
	}
	return g, nil
}

func (s *FirestoreStore) FollowSharedGroup(ctx context.Context, link models.MagicLink, uid, name, email, nowISO string) (models.SharedGroup, error) {
	if s.client == nil {
		return models.SharedGroup{}, errors.New("firestore client is nil")
	}
	g, err := s.GetSharedGroup(ctx, link.Token)
	if err != nil {
		if !errors.Is(err, ErrMagicLinkNotFound) {
			return models.SharedGroup{}, err
		}
		g = models.SharedGroup{
			Token:        link.Token,
			OwnerID:      link.OwnerID,
			Label:        link.Label,
			GroupTag:     link.GroupTag,
			Permission:   link.Permission,
			AdminUIDs:    []string{link.OwnerID},
			FollowerUIDs: []string{link.OwnerID},
			Members: []models.SharedGroupMember{
				{UID: link.OwnerID, Name: "Organizer", Role: "organizer", JoinedAt: link.CreatedAt},
			},
			UpdatedAt: nowISO,
		}
	}

	displayName := strings.TrimSpace(name)
	if displayName == "" {
		displayName = "Family Member"
	}
	hasFollower := false
	for _, id := range g.FollowerUIDs {
		if id == uid {
			hasFollower = true
			break
		}
	}
	if !hasFollower {
		g.FollowerUIDs = append(g.FollowerUIDs, uid)
	}
	foundMember := false
	for i := range g.Members {
		if g.Members[i].UID == uid {
			foundMember = true
			if displayName != "Family Member" {
				g.Members[i].Name = displayName
			}
			if email != "" {
				g.Members[i].Email = email
			}
			break
		}
	}
	if !foundMember {
		role := "follower"
		if uid == g.OwnerID {
			role = "organizer"
		}
		g.Members = append(g.Members, models.SharedGroupMember{
			UID:      uid,
			Name:     displayName,
			Email:    email,
			Role:     role,
			JoinedAt: nowISO,
		})
	}
	g.UpdatedAt = nowISO
	if _, err := s.client.Collection("shared_groups").Doc(g.Token).Set(ctx, g); err != nil {
		return models.SharedGroup{}, err
	}
	return g, nil
}

func (s *FirestoreStore) UnfollowSharedGroup(ctx context.Context, token, uid, nowISO string) error {
	if s.client == nil {
		return errors.New("firestore client is nil")
	}
	g, err := s.GetSharedGroup(ctx, token)
	if err != nil {
		return err
	}
	if uid == g.OwnerID {
		return errors.New("organizer cannot unfollow their own group")
	}
	nextFollowers := make([]string, 0, len(g.FollowerUIDs))
	for _, id := range g.FollowerUIDs {
		if id != uid {
			nextFollowers = append(nextFollowers, id)
		}
	}
	nextAdmins := make([]string, 0, len(g.AdminUIDs))
	for _, id := range g.AdminUIDs {
		if id != uid {
			nextAdmins = append(nextAdmins, id)
		}
	}
	nextMembers := make([]models.SharedGroupMember, 0, len(g.Members))
	for _, m := range g.Members {
		if m.UID != uid {
			nextMembers = append(nextMembers, m)
		}
	}
	g.FollowerUIDs = nextFollowers
	g.AdminUIDs = nextAdmins
	g.Members = nextMembers
	g.UpdatedAt = nowISO
	_, err = s.client.Collection("shared_groups").Doc(g.Token).Set(ctx, g)
	return err
}

func (s *FirestoreStore) ListUserSharedGroups(ctx context.Context, uid string) ([]models.SharedGroup, error) {
	if s.client == nil {
		return nil, errors.New("firestore client is nil")
	}
	iter := s.client.Collection("shared_groups").Where("followerUids", "array-contains", uid).Documents(ctx)
	defer iter.Stop()
	out := make([]models.SharedGroup, 0)
	for {
		doc, err := iter.Next()
		if err == iterator.Done {
			return out, nil
		}
		if err != nil {
			return nil, err
		}
		var g models.SharedGroup
		if err := doc.DataTo(&g); err != nil {
			return nil, err
		}
		if g.Token == "" {
			g.Token = doc.Ref.ID
		}
		out = append(out, g)
	}
}

func (s *FirestoreStore) SetSharedGroupCoOrganizer(
	ctx context.Context,
	token, actorUID, targetUID string,
	promote bool,
	nowISO string,
) (models.SharedGroup, error) {
	if s.client == nil {
		return models.SharedGroup{}, errors.New("firestore client is nil")
	}
	g, err := s.GetSharedGroup(ctx, token)
	if err != nil {
		return models.SharedGroup{}, err
	}
	isActorAdmin := actorUID == g.OwnerID
	for _, id := range g.AdminUIDs {
		if id == actorUID {
			isActorAdmin = true
			break
		}
	}
	if !isActorAdmin {
		return models.SharedGroup{}, errors.New("forbidden: organizer or co-organizer required")
	}
	if targetUID == g.OwnerID && !promote {
		return models.SharedGroup{}, errors.New("cannot demote original organizer")
	}

	if promote {
		exists := false
		for _, id := range g.AdminUIDs {
			if id == targetUID {
				exists = true
				break
			}
		}
		if !exists {
			g.AdminUIDs = append(g.AdminUIDs, targetUID)
		}
	} else {
		nextAdmins := make([]string, 0, len(g.AdminUIDs))
		for _, id := range g.AdminUIDs {
			if id != targetUID {
				nextAdmins = append(nextAdmins, id)
			}
		}
		g.AdminUIDs = nextAdmins
	}

	for i := range g.Members {
		if g.Members[i].UID == targetUID && g.Members[i].Role != "organizer" {
			if promote {
				g.Members[i].Role = "co_organizer"
			} else {
				g.Members[i].Role = "follower"
			}
		}
	}
	g.UpdatedAt = nowISO
	if _, err := s.client.Collection("shared_groups").Doc(g.Token).Set(ctx, g); err != nil {
		return models.SharedGroup{}, err
	}
	return g, nil
}

func (s *FirestoreStore) TransferSharedGroupOwnership(
	ctx context.Context,
	token, actorUID, targetUID, nowISO string,
) (models.SharedGroup, error) {
	if s.client == nil {
		return models.SharedGroup{}, errors.New("firestore client is nil")
	}
	g, err := s.GetSharedGroup(ctx, token)
	if err != nil {
		return models.SharedGroup{}, err
	}
	if g.OwnerID != actorUID {
		return models.SharedGroup{}, errors.New("forbidden: only the group organizer can transfer ownership")
	}
	if targetUID == "" || targetUID == actorUID {
		return models.SharedGroup{}, errors.New("select another member to transfer ownership to")
	}
	isMember := false
	for _, id := range g.FollowerUIDs {
		if id == targetUID {
			isMember = true
			break
		}
	}
	if !isMember {
		for _, m := range g.Members {
			if m.UID == targetUID {
				isMember = true
				break
			}
		}
	}
	if !isMember {
		return models.SharedGroup{}, errors.New("target user must be a current member of this shared group")
	}

	g.OwnerID = targetUID
	hasTargetAdmin := false
	hasActorAdmin := false
	for _, id := range g.AdminUIDs {
		if id == targetUID {
			hasTargetAdmin = true
		}
		if id == actorUID {
			hasActorAdmin = true
		}
	}
	if !hasTargetAdmin {
		g.AdminUIDs = append(g.AdminUIDs, targetUID)
	}
	if !hasActorAdmin {
		g.AdminUIDs = append(g.AdminUIDs, actorUID)
	}
	hasTargetFollower := false
	for _, id := range g.FollowerUIDs {
		if id == targetUID {
			hasTargetFollower = true
			break
		}
	}
	if !hasTargetFollower {
		g.FollowerUIDs = append(g.FollowerUIDs, targetUID)
	}
	for i := range g.Members {
		if g.Members[i].UID == targetUID {
			g.Members[i].Role = "organizer"
		} else if g.Members[i].UID == actorUID {
			g.Members[i].Role = "co_organizer"
		}
	}
	g.UpdatedAt = nowISO
	if _, err := s.client.Collection("shared_groups").Doc(g.Token).Set(ctx, g); err != nil {
		return models.SharedGroup{}, err
	}

	// Keep the backing magic link owner aligned with the new organizer
	if ml, mlErr := s.GetMagicLink(ctx, g.Token); mlErr == nil {
		ml.OwnerID = targetUID
		_, _ = s.client.Collection("magic_links").Doc(g.Token).Set(ctx, ml)
	}

	// When scoped to a carpool/playbook groupTag, migrate those shared events to the new organizer
	if strings.TrimSpace(g.GroupTag) != "" {
		iter := s.client.Collection("events").Where("ownerId", "==", actorUID).Documents(ctx)
		defer iter.Stop()
		for {
			doc, err := iter.Next()
			if err == iterator.Done {
				break
			}
			if err != nil {
				break
			}
			var ev models.HouseholdEvent
			if err := doc.DataTo(&ev); err != nil {
				continue
			}
			if ev.GroupTag == g.GroupTag && ev.Visibility != "private_busy" {
				_, _ = doc.Ref.Update(ctx, []firestore.Update{
					{Path: "ownerId", Value: targetUID},
					{Path: "updatedAt", Value: nowISO},
				})
			}
		}
	}

	return g, nil
}

func (s *FirestoreStore) RecordSharedGroupInvites(
	ctx context.Context,
	link models.MagicLink,
	records []models.SharedInviteRecord,
	nowISO string,
) (models.SharedGroup, error) {
	if s.client == nil {
		return models.SharedGroup{}, errors.New("firestore client is nil")
	}
	g, err := s.GetSharedGroup(ctx, link.Token)
	if err != nil {
		// Initialize the SharedGroup document if nobody has followed yet
		g = models.SharedGroup{
			Token:        link.Token,
			OwnerID:      link.OwnerID,
			Label:        link.Label,
			GroupTag:     link.GroupTag,
			Permission:   link.Permission,
			AdminUIDs:    []string{link.OwnerID},
			FollowerUIDs: []string{link.OwnerID},
			Members: []models.SharedGroupMember{
				{UID: link.OwnerID, Name: "Organizer", Role: "organizer", JoinedAt: nowISO},
			},
			UpdatedAt: nowISO,
		}
	}
	existingEmail := make(map[string]int, len(g.InvitedEmails))
	for i, inv := range g.InvitedEmails {
		existingEmail[strings.ToLower(inv.Email)] = i
	}
	existingPhone := make(map[string]int, len(g.InvitedPhones))
	for i, inv := range g.InvitedPhones {
		existingPhone[inv.Phone] = i
	}
	for _, rec := range records {
		if rec.Email != "" {
			key := strings.ToLower(rec.Email)
			if idx, ok := existingEmail[key]; ok {
				g.InvitedEmails[idx] = rec
			} else {
				existingEmail[key] = len(g.InvitedEmails)
				g.InvitedEmails = append(g.InvitedEmails, rec)
			}
		}
		if rec.Phone != "" {
			if idx, ok := existingPhone[rec.Phone]; ok {
				g.InvitedPhones[idx] = rec
			} else {
				existingPhone[rec.Phone] = len(g.InvitedPhones)
				g.InvitedPhones = append(g.InvitedPhones, rec)
			}
		}
	}
	g.UpdatedAt = nowISO
	if _, err := s.client.Collection("shared_groups").Doc(g.Token).Set(ctx, g); err != nil {
		return models.SharedGroup{}, err
	}
	return g, nil
}

func (s *FirestoreStore) GetPushSubscription(ctx context.Context, ownerID string) (models.PushSubscriptionRecord, error) {
	if s.client == nil {
		return models.PushSubscriptionRecord{}, errors.New("firestore client is nil")
	}
	doc, err := s.client.Collection("push_subscriptions").Doc(ownerID).Get(ctx)
	if err != nil {
		return models.PushSubscriptionRecord{}, err
	}
	var sub models.PushSubscriptionRecord
	if err := doc.DataTo(&sub); err != nil {
		return models.PushSubscriptionRecord{}, err
	}
	return sub, nil
}
