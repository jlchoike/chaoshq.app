package sync

import (
	"context"
	"fmt"
	"time"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
)

// WatchChannel tracks an active Google Calendar events.watch subscription
// and incremental syncToken state with 410 Gone full-resync recovery.
type WatchChannel struct {
	ChannelID  string    `json:"channelId"`
	ResourceID string    `json:"resourceId"`
	SyncToken  string    `json:"syncToken"`
	Expiration time.Time `json:"expiration"`
}

// Engine defines the Phase 1 Triage Firewall boundary for upstream sync sources
// (Google Calendar syncToken + events.watch, Google Tasks, and upstream .ics feeds).
// Every candidate returned by Sync MUST enter triage_diffs as pending before mutating events/tasks.
type Engine interface {
	HandleCalendarWebhook(ctx context.Context, channelID, resourceState string) error
	FormatTaskNoteFallback(relativeOffsetMinutes int, dueHHMM string) string
	BuildPendingDiffFromUpstream(ownerID, sourceType, raw string) models.TriageDiff
}

// DefaultEngine provides the Phase 1 webhook acknowledgment and Tasks note-fallback helpers.
type DefaultEngine struct{}

func NewDefaultEngine() *DefaultEngine {
	return &DefaultEngine{}
}

func (e *DefaultEngine) HandleCalendarWebhook(_ context.Context, _ string, _ string) error {
	// Returns nil immediately so POST /v1/webhooks/google-calendar responds 200 OK
	// without blocking Google's webhook delivery during Cloud Run cold starts.
	return nil
}

// FormatTaskNoteFallback formats the ⏰ HH:MM fallback note when a task is pinned
// relative to an event via relativeOffsetMinutes.
func (e *DefaultEngine) FormatTaskNoteFallback(relativeOffsetMinutes int, dueHHMM string) string {
	if dueHHMM != "" {
		return fmt.Sprintf("⏰ %s (-%dm before event)", dueHHMM, relativeOffsetMinutes)
	}
	return fmt.Sprintf("-%dm before event", relativeOffsetMinutes)
}

func (e *DefaultEngine) BuildPendingDiffFromUpstream(ownerID, sourceType, raw string) models.TriageDiff {
	return models.TriageDiff{
		OwnerID:    ownerID,
		SourceType: sourceType,
		RawInput:   raw,
		Status:     "pending",
		CreatedAt:  time.Now().UTC().Format(time.RFC3339),
	}
}
