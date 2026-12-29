package invites

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestParseEmailList(t *testing.T) {
	got := ParseEmailList([]string{
		"Sarah@Gmail.com, mike@yahoo.com; invalid-email",
		"  sarah@gmail.com \n coach@oakridge.edu ",
		"@missing.com",
		"nope@nodot",
	})
	want := []string{"sarah@gmail.com", "mike@yahoo.com", "coach@oakridge.edu"}
	if len(got) != len(want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("got[%d] = %q, want %q", i, got[i], want[i])
		}
	}
}

func TestBuildInviteCreatesMailtoAndSMSLinks(t *testing.T) {
	built := BuildInvite(InviteContent{
		PlaybookTitle: "Oak Ridge Carpool",
		OrganizerName: "Jamie",
		ShareURL:      "https://chaoshq-hub.cloud.run/share/tok123",
		PersonalNote:  "Mon/Wed AM open!",
		Permission:    "propose_changes",
	}, []string{"sarah@gmail.com", "mike@yahoo.com"})

	if !strings.Contains(built.Subject, "Oak Ridge Carpool") {
		t.Errorf("unexpected subject: %s", built.Subject)
	}
	if !strings.HasPrefix(built.MailtoURL, "mailto:sarah@gmail.com,mike@yahoo.com?") {
		t.Errorf("unexpected mailto: %s", built.MailtoURL)
	}
	if !strings.HasPrefix(built.SMSURL, "sms:?&body=") || !strings.Contains(built.SMSURL, "tok123") {
		t.Errorf("unexpected sms url: %s", built.SMSURL)
	}
	if !strings.Contains(built.HTMLBody, "Mon/Wed AM open!") {
		t.Errorf("expected personal note in HTML body")
	}
}

func TestResendSenderPostsExpectedPayload(t *testing.T) {
	var capturedAuth string
	var capturedBody map[string]any
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedAuth = r.Header.Get("Authorization")
		_ = json.NewDecoder(r.Body).Decode(&capturedBody)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"id":"em_123"}`))
	}))
	defer ts.Close()

	sender := &ResendSender{
		APIKey:   "re_test_key",
		From:     "ChaosHQ <invites@chaoshq.app>",
		Endpoint: ts.URL,
	}
	if err := sender.Send(context.Background(), []string{"sarah@gmail.com"}, "Subj", "Text", "<p>HTML</p>"); err != nil {
		t.Fatalf("Send returned error: %v", err)
	}
	if capturedAuth != "Bearer re_test_key" {
		t.Errorf("auth = %q, want Bearer re_test_key", capturedAuth)
	}
	if capturedBody["subject"] != "Subj" {
		t.Errorf("subject = %v, want Subj", capturedBody["subject"])
	}
}
