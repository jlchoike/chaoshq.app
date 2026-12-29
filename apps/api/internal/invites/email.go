package invites

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const MaxRecipientsPerBatch = 20

// InviteContent holds the parameters used to build a neighbor-friendly
// playbook invitation across email (HTML/text/mailto) and SMS.
type InviteContent struct {
	PlaybookTitle string
	OrganizerName string
	ShareURL      string
	PersonalNote  string
	Permission    string
}

// BuiltInvite contains ready-to-send email and SMS payloads.
type BuiltInvite struct {
	Subject   string
	TextBody  string
	HTMLBody  string
	MailtoURL string
	SMSURL    string
}

// Sender abstracts outbound transactional email delivery so handlers stay
// decoupled from any specific email vendor and can be tested deterministically.
type Sender interface {
	Send(ctx context.Context, to []string, subject, textBody, htmlBody string) error
}

// ParseEmailList normalizes, validates, deduplicates, and caps a list of raw
// email strings (supporting comma, semicolon, or newline delimiters).
func ParseEmailList(raw []string) []string {
	seen := make(map[string]bool)
	out := make([]string, 0, len(raw))
	for _, entry := range raw {
		parts := strings.FieldsFunc(entry, func(r rune) bool {
			return r == ',' || r == ';' || r == '\n' || r == '\r'
		})
		for _, p := range parts {
			email := strings.ToLower(strings.TrimSpace(p))
			if email == "" || seen[email] {
				continue
			}
			at := strings.IndexByte(email, '@')
			if at <= 0 || at >= len(email)-3 {
				continue
			}
			domain := email[at+1:]
			if !strings.Contains(domain, ".") || strings.HasPrefix(domain, ".") || strings.HasSuffix(domain, ".") {
				continue
			}
			seen[email] = true
			out = append(out, email)
			if len(out) >= MaxRecipientsPerBatch {
				return out
			}
		}
	}
	return out
}

// BuildInvite constructs consistent subject, plain-text, HTML, mailto:, and
// sms: payloads for a scoped Playbook Magic Link.
func BuildInvite(c InviteContent, recipients []string) BuiltInvite {
	title := strings.TrimSpace(c.PlaybookTitle)
	if title == "" {
		title = "Shared Family Schedule"
	}
	org := strings.TrimSpace(c.OrganizerName)
	if org == "" {
		org = "A parent in your group"
	}
	note := strings.TrimSpace(c.PersonalNote)

	actionHint := "view the schedule"
	if c.Permission == "claim_logistics" {
		actionHint = "claim open driver/helper spots and toggle riders"
	} else if c.Permission == "propose_changes" {
		actionHint = "claim open runs, toggle AM/PM riders, or suggest schedule swaps"
	}

	subject := fmt.Sprintf("You're invited: %s (ChaosHQ)", title)

	var textBuf strings.Builder
	fmt.Fprintf(&textBuf, "Hi!\n\n%s invited you to join \"%s\" on ChaosHQ.\n\n", org, title)
	if note != "" {
		fmt.Fprintf(&textBuf, "Note from %s: %s\n\n", org, note)
	}
	fmt.Fprintf(&textBuf, "Open the live schedule (no login needed) to %s:\n%s\n\n", actionHint, c.ShareURL)
	textBuf.WriteString("Already use ChaosHQ? Tap \"Add to My Board\" on the link to see these runs alongside your own family calendar.\n")
	textBody := textBuf.String()

	noteHTML := ""
	if note != "" {
		noteHTML = fmt.Sprintf(
			`<p style="margin:12px 0;padding:10px 14px;background:#F4F2EC;border-left:3px solid #D97706;border-radius:6px;color:#1F2937;"><strong>Note from %s:</strong> %s</p>`,
			html.EscapeString(org),
			html.EscapeString(note),
		)
	}
	htmlBody := fmt.Sprintf(
		`<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:520px;margin:0 auto;color:#1F2937;line-height:1.5;">
  <h2 style="margin:0 0 8px;color:#111827;">%s</h2>
  <p style="margin:0 0 12px;">%s invited you to join <strong>%s</strong> on ChaosHQ.</p>
  %s
  <p style="margin:0 0 16px;">Open the link below (no login required) to %s:</p>
  <p style="margin:0 0 20px;"><a href="%s" style="display:inline-block;background:#111827;color:#FFFFFF;text-decoration:none;padding:11px 18px;border-radius:8px;font-weight:700;">Open %s</a></p>
  <p style="font-size:12px;color:#6B7280;">Already use ChaosHQ? Tap <strong>Add to My Board</strong> inside the link so these runs appear right alongside your own family calendar.</p>
</div>`,
		html.EscapeString(title),
		html.EscapeString(org),
		html.EscapeString(title),
		noteHTML,
		html.EscapeString(actionHint),
		html.EscapeString(c.ShareURL),
		html.EscapeString(title),
	)

	// mailto: uses %20 for spaces (url.PathEscape style via QueryEscape replacement)
	q := url.Values{}
	q.Set("subject", subject)
	q.Set("body", textBody)
	mailtoQuery := strings.ReplaceAll(q.Encode(), "+", "%20")
	mailtoURL := fmt.Sprintf("mailto:%s?%s", strings.Join(recipients, ","), mailtoQuery)

	smsMsg := fmt.Sprintf("Join our %s schedule (no login needed): %s", title, c.ShareURL)
	if note != "" {
		smsMsg = fmt.Sprintf("Join our %s schedule (%s): %s", title, note, c.ShareURL)
	}
	smsQuery := strings.ReplaceAll(url.QueryEscape(smsMsg), "+", "%20")
	smsURL := "sms:?&body=" + smsQuery

	return BuiltInvite{
		Subject:   subject,
		TextBody:  textBody,
		HTMLBody:  htmlBody,
		MailtoURL: mailtoURL,
		SMSURL:    smsURL,
	}
}

// ResendSender delivers transactional emails via Resend's REST API
// (free tier: 3,000 emails/month, 100/day).
type ResendSender struct {
	APIKey     string
	From       string
	Endpoint   string
	HTTPClient *http.Client
}

func (r *ResendSender) Send(ctx context.Context, to []string, subject, textBody, htmlBody string) error {
	if strings.TrimSpace(r.APIKey) == "" {
		return fmt.Errorf("resend API key is not configured")
	}
	from := strings.TrimSpace(r.From)
	if from == "" {
		from = "ChaosHQ <invites@chaoshq.app>"
	}
	endpoint := strings.TrimSpace(r.Endpoint)
	if endpoint == "" {
		endpoint = "https://api.resend.com/emails"
	}
	client := r.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second}
	}

	payload := map[string]any{
		"from":    from,
		"to":      to,
		"subject": subject,
		"text":    textBody,
		"html":    htmlBody,
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(r.APIKey))
	req.Header.Set("Content-Type", "application/json")

	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("resend API returned status %d", resp.StatusCode)
	}
	return nil
}
