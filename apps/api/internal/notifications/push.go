package notifications

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	webpush "github.com/SherClockHolmes/webpush-go"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
)

// PushPayload is the JSON message delivered to public/sw.js's push listener.
type PushPayload struct {
	Title      string `json:"title"`
	Body       string `json:"body"`
	TargetMode string `json:"targetMode,omitempty"`
	TargetDate string `json:"targetDate,omitempty"`
}

// PushSender abstracts server-side Web Push delivery behind a narrow interface.
type PushSender interface {
	PublicKey() string
	SendPush(ctx context.Context, sub models.PushSubscriptionRecord, payload PushPayload) error
}

// WebPushSender sends RFC 8291 / VAPID Web Push notifications directly to
// Chrome, Edge, Firefox, Android, and iOS Home Screen PWA push endpoints at $0.
type WebPushSender struct {
	VAPIDPublicKey  string
	VAPIDPrivateKey string
	Subscriber      string // mailto: or https: contact for push services
}

func (w *WebPushSender) PublicKey() string {
	return strings.TrimSpace(w.VAPIDPublicKey)
}

func (w *WebPushSender) SendPush(_ context.Context, sub models.PushSubscriptionRecord, payload PushPayload) error {
	pub := strings.TrimSpace(w.VAPIDPublicKey)
	priv := strings.TrimSpace(w.VAPIDPrivateKey)
	if pub == "" || priv == "" {
		return fmt.Errorf("VAPID keys are not configured")
	}
	if strings.TrimSpace(sub.Endpoint) == "" || strings.TrimSpace(sub.P256dh) == "" || strings.TrimSpace(sub.Auth) == "" {
		return fmt.Errorf("incomplete push subscription")
	}
	subscriber := strings.TrimSpace(w.Subscriber)
	if subscriber == "" {
		subscriber = "alerts@chaoshq.app"
	}

	raw, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	wpSub := &webpush.Subscription{
		Endpoint: sub.Endpoint,
		Keys: webpush.Keys{
			P256dh: sub.P256dh,
			Auth:   sub.Auth,
		},
	}

	resp, err := webpush.SendNotification(raw, wpSub, &webpush.Options{
		Subscriber:      subscriber,
		VAPIDPublicKey:  pub,
		VAPIDPrivateKey: priv,
		TTL:             3600,
	})
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("push service returned status %d", resp.StatusCode)
	}
	return nil
}
