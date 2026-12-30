package share

import (
	"errors"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
)

var (
	ErrChipNotFound       = errors.New("helper spot not found")
	ErrChipAlreadyClaimed = errors.New("helper spot is already claimed by someone else")
	ErrEventNotFound      = errors.New("event not found in this share scope")
	rePlusAlias           = regexp.MustCompile(`(?i)inbox\+([a-z0-9_-]{4,40})@`)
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
		var riders []models.RiderStatus
		if len(ev.Riders) > 0 {
			riders = make([]models.RiderStatus, len(ev.Riders))
			copy(riders, ev.Riders)
		}
		var participants []string
		if len(ev.Participants) > 0 {
			participants = make([]string, len(ev.Participants))
			copy(participants, ev.Participants)
		}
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
			Riders:         riders,
			PlanOwner:      ev.PlanOwner,
			Participants:   participants,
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

// ClaimRecurringChips claims (or unclaims) every matching weekday + startTime +
// chipType slot on or after the seed event's date within the same groupTag.
// Spots already claimed by another neighbor are safely skipped without overwriting.
func ClaimRecurringChips(
	events []models.HouseholdEvent,
	groupTag string,
	seedChipID string,
	guestName string,
	unclaim bool,
) ([]models.HouseholdEvent, int, error) {
	filterTag := strings.TrimSpace(groupTag)
	trimmedName := strings.TrimSpace(guestName)
	if !unclaim && trimmedName == "" {
		trimmedName = "Guest"
	}

	var seedEvent *models.HouseholdEvent
	var seedChipType string
	for i := range events {
		ev := &events[i]
		if ev.Visibility == "private_busy" || (filterTag != "" && ev.GroupTag != filterTag) {
			continue
		}
		for _, ch := range ev.LogisticsChips {
			if ch.ID == seedChipID {
				seedEvent = ev
				seedChipType = ch.Type
				break
			}
		}
		if seedEvent != nil {
			break
		}
	}
	if seedEvent == nil {
		return nil, 0, ErrChipNotFound
	}

	seedTime, err := time.Parse("2006-01-02", seedEvent.Date)
	if err != nil {
		return nil, 0, ErrChipNotFound
	}
	targetWeekday := seedTime.Weekday()

	updatedEvents := make([]models.HouseholdEvent, 0)
	skipped := 0
	for _, ev := range events {
		if ev.Visibility == "private_busy" || (filterTag != "" && ev.GroupTag != filterTag) {
			continue
		}
		if ev.Date < seedEvent.Date || ev.StartTime != seedEvent.StartTime {
			continue
		}
		dt, err := time.Parse("2006-01-02", ev.Date)
		if err != nil || dt.Weekday() != targetWeekday {
			continue
		}

		for idx, ch := range ev.LogisticsChips {
			if ch.Type != seedChipType {
				continue
			}
			if unclaim {
				if !ch.Claimed || (trimmedName != "" && !strings.EqualFold(strings.TrimSpace(ch.Assignee), trimmedName)) {
					continue
				}
				copied := ev
				copied.LogisticsChips = make([]models.LogisticsChip, len(ev.LogisticsChips))
				copy(copied.LogisticsChips, ev.LogisticsChips)
				copied.LogisticsChips[idx].Claimed = false
				copied.LogisticsChips[idx].Assignee = ""
				updatedEvents = append(updatedEvents, copied)
				break
			}
			if ch.Claimed && !strings.EqualFold(strings.TrimSpace(ch.Assignee), trimmedName) {
				skipped++
				break
			}
			copied := ev
			copied.LogisticsChips = make([]models.LogisticsChip, len(ev.LogisticsChips))
			copy(copied.LogisticsChips, ev.LogisticsChips)
			copied.LogisticsChips[idx].Claimed = true
			copied.LogisticsChips[idx].Assignee = trimmedName
			updatedEvents = append(updatedEvents, copied)
			break
		}
	}

	return updatedEvents, skipped, nil
}

// ToggleRiderOnEvent toggles whether riderName is riding on a specific AM or PM
// run (or adds them if not yet listed), strictly enforcing groupTag scoping.
func ToggleRiderOnEvent(
	events []models.HouseholdEvent,
	groupTag string,
	eventID string,
	riderName string,
	riding bool,
) (models.HouseholdEvent, error) {
	filterTag := strings.TrimSpace(groupTag)
	cleanRider := strings.TrimSpace(riderName)
	if cleanRider == "" {
		return models.HouseholdEvent{}, errors.New("rider name is required")
	}
	if len(cleanRider) > 40 {
		cleanRider = cleanRider[:40]
	}

	for _, ev := range events {
		if ev.ID != eventID || ev.Visibility == "private_busy" {
			continue
		}
		if filterTag != "" && ev.GroupTag != filterTag {
			continue
		}
		updated := ev
		updated.Riders = make([]models.RiderStatus, len(ev.Riders))
		copy(updated.Riders, ev.Riders)

		found := false
		for i := range updated.Riders {
			if strings.EqualFold(strings.TrimSpace(updated.Riders[i].Name), cleanRider) {
				updated.Riders[i].Riding = riding
				found = true
				break
			}
		}
		if !found && len(updated.Riders) < 15 {
			updated.Riders = append(updated.Riders, models.RiderStatus{
				Name:   cleanRider,
				Riding: riding,
			})
		}
		return updated, nil
	}
	return models.HouseholdEvent{}, ErrEventNotFound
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
