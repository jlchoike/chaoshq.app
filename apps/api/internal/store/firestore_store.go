package store

import (
	"context"
	"errors"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/iterator"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
)

// HouseholdStore abstracts persistence behind a narrow domain interface so HTTP
// handlers never couple to Firestore iterators or gRPC status codes and can be
// tested deterministically in memory.
type HouseholdStore interface {
	GetReminderPrefs(ctx context.Context, ownerID, defaultTZ string) (models.ReminderPreferences, error)
	ListEvents(ctx context.Context, ownerID string) ([]models.HouseholdEvent, error)
	ListTriageDiffs(ctx context.Context, ownerID string) ([]models.TriageDiff, error)
	CountConfiguredHouseholds(ctx context.Context, limit int) (int, error)
}

// FirestoreStore implements HouseholdStore against Firestore Enterprise.
type FirestoreStore struct {
	client *firestore.Client
}

func NewFirestoreStore(client *firestore.Client) *FirestoreStore {
	return &FirestoreStore{client: client}
}

// DefaultReminderPrefs defines the household's zero-noise baseline when no
// preference document exists yet (defining missing-prefs out of existence).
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

func (s *FirestoreStore) CountConfiguredHouseholds(ctx context.Context, limit int) (int, error) {
	if s.client == nil {
		return 0, errors.New("firestore client is nil")
	}
	if limit <= 0 {
		limit = 50
	}
	iter := s.client.Collection("reminder_prefs").Limit(limit).Documents(ctx)
	defer iter.Stop()

	count := 0
	for {
		_, err := iter.Next()
		if err == iterator.Done {
			return count, nil
		}
		if err != nil {
			return 0, err
		}
		count++
	}
}
