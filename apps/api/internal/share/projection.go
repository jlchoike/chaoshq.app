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

// ProjectSharedEvents enforces the ChaosHQ privacy boundary for /share/[token].
func ProjectSharedEvents(events []models.HouseholdEvent) []models.SharedEventProjection {
	return ProjectSharedEventsForGroup(events, "")
}

// ProjectSharedEventsForGroup strips private_busy blocks, ownerId, internal
// notes, and linked tasks, and when groupTag is non-empty, restricts the view
// strictly to events belonging to that Playbook/Carpool group.
func ProjectSharedEventsForGroup(events []models.HouseholdEvent, groupTag string) []models.SharedEventProjection {
	filterTag := strings.TrimSpace(groupTag)
	out := make([]models.SharedEventProjection, 0, len(events))
	for _, ev := range events {
		if ev.Visibility == "private_busy" {
			continue
		}
		if filterTag != "" && ev.GroupTag != filterTag {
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
			GroupTag:       ev.GroupTag,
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

// ClaimChipOnEvents claims or unclaims chipID across any visible event.
func ClaimChipOnEvents(
	events []models.HouseholdEvent,
	chipID string,
	guestName string,
	unclaim bool,
) (models.HouseholdEvent, error) {
	return ClaimChipOnEventsForGroup(events, "", chipID, guestName, unclaim)
}

// ClaimChipOnEventsForGroup atomically claims/unclaims chipID while enforcing
// optional groupTag scoping so a carpool link can never touch outside events.
func ClaimChipOnEventsForGroup(
	events []models.HouseholdEvent,
	groupTag string,
	chipID string,
	guestName string,
	unclaim bool,
) (models.HouseholdEvent, error) {
	filterTag := strings.TrimSpace(groupTag)
	trimmedName := strings.TrimSpace(guestName)
	for _, ev := range events {
		if ev.Visibility == "private_busy" {
			continue
		}
		if filterTag != "" && ev.GroupTag != filterTag {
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
