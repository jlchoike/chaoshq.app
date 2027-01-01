package models

type LogisticsChip struct {
	ID       string `json:"id" firestore:"id"`
	Type     string `json:"type" firestore:"type"`
	Label    string `json:"label" firestore:"label"`
	Assignee string `json:"assignee" firestore:"assignee"`
	Claimed  bool   `json:"claimed" firestore:"claimed"`
}

type RiderStatus struct {
	Name   string `json:"name" firestore:"name"`
	Riding bool   `json:"riding" firestore:"riding"`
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
	Riders         []RiderStatus   `json:"riders,omitempty" firestore:"riders,omitempty"`
	PlanOwner      string          `json:"planOwner,omitempty" firestore:"planOwner,omitempty"`
	Participants   []string        `json:"participants,omitempty" firestore:"participants,omitempty"`
	Notes          string          `json:"notes" firestore:"notes"`
	GroupTag       string          `json:"groupTag,omitempty" firestore:"groupTag,omitempty"`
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

// HouseholdMember represents a household participant (Zero-CRM: id, display_name,
// role, color, and optional auth_uid). Legacy uid/name/email/joinedAt fields are
// retained for backward compatibility with existing Firestore documents.
type HouseholdMember struct {
	ID          string `json:"id,omitempty" firestore:"id,omitempty"`
	DisplayName string `json:"display_name,omitempty" firestore:"display_name,omitempty"`
	Role        string `json:"role" firestore:"role"`
	Color       string `json:"color,omitempty" firestore:"color,omitempty"`
	AuthUID     string `json:"auth_uid,omitempty" firestore:"auth_uid,omitempty"`
	UID         string `json:"uid,omitempty" firestore:"uid,omitempty"`
	Name        string `json:"name,omitempty" firestore:"name,omitempty"`
	Email       string `json:"email,omitempty" firestore:"email,omitempty"`
	JoinedAt    string `json:"joinedAt,omitempty" firestore:"joinedAt,omitempty"`
}

// Household models a multi-member family hub (up to 6 full members) with a
// shareable invite code and a private Email-to-Inbox alias.
type Household struct {
	ID         string            `json:"id" firestore:"-"`
	Name       string            `json:"name" firestore:"name"`
	OwnerID    string            `json:"ownerId" firestore:"ownerId"`
	MemberUIDs []string          `json:"memberUids" firestore:"memberUids"`
	Members    []HouseholdMember `json:"members" firestore:"members"`
	InviteCode string            `json:"inviteCode" firestore:"inviteCode"`
	EmailAlias string            `json:"emailAlias" firestore:"emailAlias"`
	CreatedAt  string            `json:"createdAt" firestore:"createdAt"`
	UpdatedAt  string            `json:"updatedAt" firestore:"updatedAt"`
}

// MagicLink grants zero-login scoped access to SharedEventProjection for
// grandparents, babysitters, coaches, and carpool parents.
type MagicLink struct {
	Token      string `json:"token" firestore:"token"`
	OwnerID    string `json:"ownerId" firestore:"ownerId"`
	Label      string `json:"label" firestore:"label"`
	Permission string `json:"permission" firestore:"permission"` // view_only | claim_logistics | propose_changes
	GroupTag   string `json:"groupTag,omitempty" firestore:"groupTag,omitempty"`
	ExpiresAt  string `json:"expiresAt" firestore:"expiresAt"`
	CreatedAt  string `json:"createdAt" firestore:"createdAt"`
}

// SharedEventProjection is the strict privacy boundary for /share/[token].
// By invariant, it never exposes private_busy blocks, ownerId, internal notes,
// Google Calendar IDs, or linked household tasks.
type SharedEventProjection struct {
	ID             string          `json:"id"`
	Title          string          `json:"title"`
	Date           string          `json:"date"`
	StartTime      string          `json:"startTime"`
	EndTime        string          `json:"endTime"`
	Location       string          `json:"location"`
	Category       string          `json:"category"`
	GroupTag       string          `json:"groupTag,omitempty"`
	LogisticsChips []LogisticsChip `json:"logisticsChips"`
	Riders         []RiderStatus   `json:"riders,omitempty"`
	PlanOwner      string          `json:"planOwner,omitempty"`
	Participants   []string        `json:"participants,omitempty"`
}

// PushSubscriptionRecord stores a Web Push / FCM subscription for Heads-Up alerts.
type PushSubscriptionRecord struct {
	OwnerID   string `json:"ownerId" firestore:"ownerId"`
	Endpoint  string `json:"endpoint" firestore:"endpoint"`
	P256dh    string `json:"p256dh" firestore:"p256dh"`
	Auth      string `json:"auth" firestore:"auth"`
	UserAgent string `json:"userAgent" firestore:"userAgent"`
	UpdatedAt string `json:"updatedAt" firestore:"updatedAt"`
}

// SharedGroupMember represents a signed-in ChaosHQ user participating in a
// shared carpool/playbook group as organizer, co_organizer, or follower.
type SharedGroupMember struct {
	UID      string `json:"uid" firestore:"uid"`
	Name     string `json:"name" firestore:"name"`
	Email    string `json:"email" firestore:"email"`
	Role     string `json:"role" firestore:"role"` // organizer | co_organizer | follower
	JoinedAt string `json:"joinedAt" firestore:"joinedAt"`
}

// SharedGroup bridges multiple ChaosHQ households around a shared Magic Link /
// Playbook without requiring zero-login neighbors to create accounts.
type SharedInviteRecord struct {
	Email        string `json:"email,omitempty" firestore:"email,omitempty"`
	Phone        string `json:"phone,omitempty" firestore:"phone,omitempty"`
	InvitedByUID string `json:"invitedByUid" firestore:"invitedByUid"`
	DeliveryMode string `json:"deliveryMode" firestore:"deliveryMode"` // "email_sent" | "mailto_fallback" | "sms_sent" | "sms_fallback"
	SentAt       string `json:"sentAt" firestore:"sentAt"`
}

type SharedGroup struct {
	Token         string               `json:"token" firestore:"token"`
	OwnerID       string               `json:"ownerId" firestore:"ownerId"`
	Label         string               `json:"label" firestore:"label"`
	GroupTag      string               `json:"groupTag,omitempty" firestore:"groupTag,omitempty"`
	Permission    string               `json:"permission" firestore:"permission"`
	AdminUIDs     []string             `json:"adminUids" firestore:"adminUids"`
	FollowerUIDs  []string             `json:"followerUids" firestore:"followerUids"`
	Members       []SharedGroupMember  `json:"members" firestore:"members"`
	InvitedEmails []SharedInviteRecord `json:"invitedEmails,omitempty" firestore:"invitedEmails,omitempty"`
	InvitedPhones []SharedInviteRecord `json:"invitedPhones,omitempty" firestore:"invitedPhones,omitempty"`
	UpdatedAt     string               `json:"updatedAt" firestore:"updatedAt"`
}

// FollowedSharedEvent decorates SharedEventProjection with routing metadata so
// a followed carpool appears natively on another ChaosHQ household's board.
type FollowedSharedEvent struct {
	SharedEventProjection
	ShareToken string `json:"shareToken"`
	GroupLabel string `json:"groupLabel"`
	CanManage  bool   `json:"canManage"`
}
