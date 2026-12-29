package notifications

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode"
)

const MaxSMSRecipientsPerBatch = 20

// SMSSender abstracts outbound transactional SMS delivery (e.g., Twilio, Telnyx)
// behind a narrow interface so handlers stay vendor-neutral and testable.
type SMSSender interface {
	SendSMS(ctx context.Context, to, body string) error
}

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
// recipients (if provided) and body text for $0 device-native texting.
func BuildSMSLink(recipients []string, body string) string {
	encoded := strings.ReplaceAll(url.QueryEscape(strings.TrimSpace(body)), "+", "%20")
	if len(recipients) == 0 {
		return "sms:?&body=" + encoded
	}
	return fmt.Sprintf("sms:%s?&body=%s", strings.Join(recipients, ","), encoded)
}

// TwilioSender delivers outbound SMS via Twilio's Messages REST API.
type TwilioSender struct {
	AccountSID string
	AuthToken  string
	FromNumber string
	BaseURL    string // optional override for testing
	HTTPClient *http.Client
}

func (t *TwilioSender) SendSMS(ctx context.Context, to, body string) error {
	sid := strings.TrimSpace(t.AccountSID)
	tok := strings.TrimSpace(t.AuthToken)
	from := strings.TrimSpace(t.FromNumber)
	if sid == "" || tok == "" || from == "" {
		return fmt.Errorf("twilio SMS credentials are not configured")
	}
	base := strings.TrimRight(strings.TrimSpace(t.BaseURL), "/")
	if base == "" {
		base = "https://api.twilio.com"
	}
	endpoint := fmt.Sprintf("%s/2010-04-01/Accounts/%s/Messages.json", base, url.PathEscape(sid))

	form := url.Values{}
	form.Set("From", from)
	form.Set("To", to)
	form.Set("Body", body)

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return err
	}
	req.SetBasicAuth(sid, tok)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	client := t.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second}
	}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("twilio API returned status %d", resp.StatusCode)
	}
	return nil
}
