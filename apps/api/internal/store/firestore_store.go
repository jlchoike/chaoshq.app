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
	SaveReminderPrefs(ctx context.Context, prefs models.ReminderPreferences) error
	ListEvents(ctx context.Context, ownerID string) ([]models.HouseholdEvent, error)
	ListTasks(ctx context.Context, ownerID string) ([]models.HouseholdTask, error)
	ListTriageDiffs(ctx context.Context, ownerID string) ([]models.TriageDiff, error)
	CreateTriageDiff(ctx context.Context, diff models.TriageDiff) (string, error)
	ResolveTriageDiff(ctx context.Context, ownerID, diffID, resolution, resolvedAt string) error
	ListAllReminderPrefs(ctx context.Context, limit int) ([]models.ReminderPreferences, error)
	CreateNudgeIfNotExists(ctx context.Context, nudge models.SyncNudgeRecord) (bool, error)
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
