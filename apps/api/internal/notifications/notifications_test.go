package notifications

import (
	"context"
	"strings"
	"testing"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
)

func TestParsePhoneList(t *testing.T) {
	got := ParsePhoneList([]string{
		"(313) 555-0199, 1-248-555-0123; bad-number",
		"3135550199\n+44 20 7946 0958",
	})
	want := []string{"+13135550199", "+12485550123", "+442079460958"}
	if len(got) != len(want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("got[%d] = %q, want %q", i, got[i], want[i])
		}
	}
}

func TestBuildSMSLinkAndWebPushValidation(t *testing.T) {
	link := BuildSMSLink([]string{"+13135550199"}, "Join Carpool: https://chaoshq-hub.cloud.run/share/abc")
	if !strings.HasPrefix(link, "sms:+13135550199?&body=") {
		t.Fatalf("unexpected sms link: %s", link)
	}

	wp := &WebPushSender{}
	if err := wp.SendPush(context.Background(), models.PushSubscriptionRecord{}, PushPayload{Title: "Hi"}); err == nil {
		t.Fatalf("expected error when VAPID keys are missing")
	}
}
