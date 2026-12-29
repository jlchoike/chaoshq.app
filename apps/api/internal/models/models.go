package models

type LogisticsChip struct {
	ID       string `json:"id" firestore:"id"`
	Type     string `json:"type" firestore:"type"`
	Label    string `json:"label" firestore:"label"`
	Assignee string `json:"assignee" firestore:"assignee"`
	Claimed  bool   `json:"claimed" firestore:"claimed"`
}

type HouseholdEvent struct {
	ID             string          `json:"id" firestore:"-"`
	OwnerID        string          `json:"ownerId" firestore:"ownerId"`
	Title          string          `json:"title" firestore:"title"`
	Date           string          `json:"date" firestore:"date"`
	StartTime      string          `json:"startTime" firestore:"startTime"`
	EndTime        string          `json:"endTime" firestore:"endTime"`
	Location       string          `json:"location" firestore:"location"`
	Category       string          `json:"category" firestore:"category"`
	Visibility     string          `json:"visibility" firestore:"visibility"`
	Source         string          `json:"source" firestore:"source"`
	LogisticsChips []LogisticsChip `json:"logisticsChips" firestore:"logisticsChips"`
	Notes          string          `json:"notes" firestore:"notes"`
	CreatedAt      string          `json:"createdAt" firestore:"createdAt"`
	UpdatedAt      string          `json:"updatedAt" firestore:"updatedAt"`
}

type HouseholdTask struct {
	ID                    string `json:"id" firestore:"-"`
	OwnerID               string `json:"ownerId" firestore:"ownerId"`
	Title                 string `json:"title" firestore:"title"`
	DueDate               string `json:"dueDate" firestore:"dueDate"`
	DueTime               string `json:"dueTime" firestore:"dueTime"`
	EventID               string `json:"eventId" firestore:"eventId"`
	RelativeOffsetMinutes *int   `json:"relativeOffsetMinutes" firestore:"relativeOffsetMinutes"`
	Completed             bool   `json:"completed" firestore:"completed"`
	Assignee              string `json:"assignee" firestore:"assignee"`
	CreatedAt             string `json:"createdAt" firestore:"createdAt"`
	UpdatedAt             string `json:"updatedAt" firestore:"updatedAt"`
}

type TriageDiff struct {
	ID                string          `json:"id" firestore:"-"`
	OwnerID           string          `json:"ownerId" firestore:"ownerId"`
	SourceType        string          `json:"sourceType" firestore:"sourceType"`
	RawInput          string          `json:"rawInput" firestore:"rawInput"`
	ActionType        string          `json:"actionType" firestore:"actionType"`
	Status            string          `json:"status" firestore:"status"`
	ProposedTitle     string          `json:"proposedTitle" firestore:"proposedTitle"`
	ProposedDate      string          `json:"proposedDate" firestore:"proposedDate"`
	ProposedStartTime string          `json:"proposedStartTime" firestore:"proposedStartTime"`
	ProposedEndTime   string          `json:"proposedEndTime" firestore:"proposedEndTime"`
	ProposedLocation  string          `json:"proposedLocation" firestore:"proposedLocation"`
	ProposedCategory  string          `json:"proposedCategory" firestore:"proposedCategory"`
	ProposedChips     []LogisticsChip `json:"proposedChips" firestore:"proposedChips"`
	TargetEventID     string          `json:"targetEventId" firestore:"targetEventId"`
	Confidence        float64         `json:"confidence" firestore:"confidence"`
	CreatedAt         string          `json:"createdAt" firestore:"createdAt"`
	ResolvedAt        string          `json:"resolvedAt" firestore:"resolvedAt"`
}

type ReminderPreferences struct {
	ID                   string `json:"id" firestore:"-"`
	OwnerID              string `json:"ownerId" firestore:"ownerId"`
	Timezone             string `json:"timezone" firestore:"timezone"`
	QuietStart           string `json:"quietStart" firestore:"quietStart"`
	QuietEnd             string `json:"quietEnd" firestore:"quietEnd"`
	MorningDigestTime    string `json:"morningDigestTime" firestore:"morningDigestTime"`
	LeadMinutes          int    `json:"leadMinutes" firestore:"leadMinutes"`
	LogisticsNudges      bool   `json:"logisticsNudges" firestore:"logisticsNudges"`
	TriageSummaryEnabled bool   `json:"triageSummaryEnabled" firestore:"triageSummaryEnabled"`
	UpdatedAt            string `json:"updatedAt" firestore:"updatedAt"`
}

// SyncNudgeRecord carries deterministic idempotency ID (<trigger>_<YYYY-MM-DD>)
// and deep-link routing metadata (target_mode + target_date).
type SyncNudgeRecord struct {
	ID          string `json:"id" firestore:"id"`
	OwnerID     string `json:"ownerId" firestore:"ownerId"`
	Trigger     string `json:"trigger" firestore:"trigger"`
	Kind        string `json:"kind" firestore:"kind"`
	Title       string `json:"title" firestore:"title"`
	Detail      string `json:"detail" firestore:"detail"`
	TargetMode  string `json:"target_mode" firestore:"target_mode"`
	TargetDate  string `json:"target_date" firestore:"target_date"`
	HeldByQuiet bool   `json:"heldByQuiet" firestore:"heldByQuiet"`
	CreatedAt   string `json:"createdAt" firestore:"createdAt"`
}
