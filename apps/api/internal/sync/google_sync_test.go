package sync

import (
	"context"
	"testing"
)

func TestDefaultEngineInvariants(t *testing.T) {
	eng := NewDefaultEngine()

	if err := eng.HandleCalendarWebhook(context.Background(), "ch-1", "exists"); err != nil {
		t.Fatalf("expected webhook acknowledgment to succeed, got %v", err)
	}

	if got := eng.FormatTaskNoteFallback(45, "16:45"); got != "⏰ 16:45 (-45m before event)" {
		t.Errorf("FormatTaskNoteFallback with time = %q", got)
	}
	if got := eng.FormatTaskNoteFallback(30, ""); got != "-30m before event" {
		t.Errorf("FormatTaskNoteFallback without time = %q", got)
	}

	diff := eng.BuildPendingDiffFromUpstream("uid-1", "ics", "BEGIN:VEVENT")
	if diff.Status != "pending" {
		t.Errorf("Triage Firewall invariant violated: expected status=pending, got %q", diff.Status)
	}
	if diff.OwnerID != "uid-1" {
		t.Errorf("expected OwnerID=uid-1, got %q", diff.OwnerID)
	}
}
