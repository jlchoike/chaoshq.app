package share

import (
	"errors"
	"regexp"
	"sort"
	"strings"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
)

var (
	ErrChipNotFound      = errors.New("helper spot not found")
	ErrChipAlreadyClaimed = errors.New("helper spot is already claimed by someone else")
	rePlusAlias          = regexp.MustCompile(`(?i)inbox\+([a-z0-9_-]{4,40})@`)
)

// ProjectSharedEvents enforces the ChaosHQ privacy boundary for /share/[token]:
// private_busy work blocks, ownerId, internal notes, and linked tasks are
// strictly stripped before anything leaves the server.
func ProjectSharedEvents(events []models.HouseholdEvent) []models.SharedEventProjection {
	out := make([]models.SharedEventProjection, 0, len(events))
	for _, ev := range events {
		if ev.Visibility == "private_busy" {
			continue
		}
		chips := make([]models.LogisticsChip, len(ev.LogisticsChips))
		copy(chips, ev.LogisticsChips)
		out = append(out, models.SharedEventProjection{
			ID:             ev.ID,
			Title:          ev.Title,
			Date:           ev.Date,
			StartTime:      ev.StartTime,
			EndTime:        ev.EndTime,
			Location:       ev.Location,
			Category:       ev.Category,
			LogisticsChips: chips,
		})
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Date != out[j].Date {
			return out[i].Date < out[j].Date
		}
		return out[i].StartTime < out[j].StartTime
	})
	return out
}

// ClaimChipOnEvents finds chipID across events and atomically claims or unclaims
// it, returning the updated event and preventing silent double-claiming.
func ClaimChipOnEvents(
	events []models.HouseholdEvent,
	chipID string,
	guestName string,
	unclaim bool,
) (models.HouseholdEvent, error) {
	trimmedName := strings.TrimSpace(guestName)
	for _, ev := range events {
		if ev.Visibility == "private_busy" {
			continue
		}
		for idx, ch := range ev.LogisticsChips {
			if ch.ID != chipID {
				continue
			}
			updated := ev
			updated.LogisticsChips = make([]models.LogisticsChip, len(ev.LogisticsChips))
			copy(updated.LogisticsChips, ev.LogisticsChips)

			if unclaim {
				updated.LogisticsChips[idx].Claimed = false
				updated.LogisticsChips[idx].Assignee = ""
				return updated, nil
			}
			if ch.Claimed && !strings.EqualFold(strings.TrimSpace(ch.Assignee), trimmedName) {
				return models.HouseholdEvent{}, ErrChipAlreadyClaimed
			}
			if trimmedName == "" {
				trimmedName = "Guest"
			}
			updated.LogisticsChips[idx].Claimed = true
			updated.LogisticsChips[idx].Assignee = trimmedName
			return updated, nil
		}
	}
	return models.HouseholdEvent{}, ErrChipNotFound
}

// ExtractEmailAlias parses a recipient header such as
// "ChaosHQ <inbox+a1b2c3d4@chaoshq.app>" and returns "a1b2c3d4".
func ExtractEmailAlias(recipient string) string {
	m := rePlusAlias.FindStringSubmatch(strings.TrimSpace(recipient))
	if len(m) < 2 {
		return ""
	}
	return strings.ToLower(m[1])
}
