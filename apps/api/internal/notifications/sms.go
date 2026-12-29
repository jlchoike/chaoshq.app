package notifications

import (
	"fmt"
	"net/url"
	"strings"
	"unicode"
)

const MaxSMSRecipientsPerBatch = 20

// ParsePhoneList extracts, normalizes to E.164 (defaulting 10-digit US numbers
// to +1), deduplicates, and caps phone numbers from comma/semicolon/newline input.
func ParsePhoneList(raw []string) []string {
	seen := make(map[string]bool)
	out := make([]string, 0, len(raw))
	for _, entry := range raw {
		parts := strings.FieldsFunc(entry, func(r rune) bool {
			return r == ',' || r == ';' || r == '\n' || r == '\r'
		})
		for _, p := range parts {
			normalized := NormalizePhone(p)
			if normalized == "" || seen[normalized] {
				continue
			}
			seen[normalized] = true
			out = append(out, normalized)
			if len(out) >= MaxSMSRecipientsPerBatch {
				return out
			}
		}
	}
	return out
}

// NormalizePhone strips formatting characters and returns an E.164 phone number
// (e.g., "(313) 555-0199" -> "+13135550199"), or "" if invalid.
func NormalizePhone(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	hasPlus := strings.HasPrefix(trimmed, "+")
	var digits strings.Builder
	for _, r := range trimmed {
		if unicode.IsDigit(r) {
			digits.WriteRune(r)
		}
	}
	d := digits.String()
	if len(d) == 10 && !hasPlus {
		return "+1" + d
	}
	if len(d) == 11 && strings.HasPrefix(d, "1") && !hasPlus {
		return "+" + d
	}
	if hasPlus && len(d) >= 10 && len(d) <= 15 {
		return "+" + d
	}
	return ""
}

// BuildSMSLink builds a cross-platform mobile sms: URI pre-filled with
// recipients (if provided) and body text for $0 outbound texting directly
// from the parent's personal phone Messages app.
func BuildSMSLink(recipients []string, body string) string {
	encoded := strings.ReplaceAll(url.QueryEscape(strings.TrimSpace(body)), "+", "%20")
	if len(recipients) == 0 {
		return "sms:?&body=" + encoded
	}
	return fmt.Sprintf("sms:%s?&body=%s", strings.Join(recipients, ","), encoded)
}
