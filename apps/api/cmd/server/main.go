package main

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"cloud.google.com/go/firestore"
	firebase "firebase.google.com/go/v4"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/api"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/intake"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/invites"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/notifications"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/store"
	synceng "github.com/jlchoike/chaoshq.app/apps/api/internal/sync"
)

type appletConfig struct {
	ProjectID           string `json:"projectId"`
	FirestoreDatabaseID string `json:"firestoreDatabaseId"`
}

func loadAppletConfig() appletConfig {
	paths := []string{
		"firebase-applet-config.json",
		filepath.Join("..", "..", "firebase-applet-config.json"),
	}
	for _, p := range paths {
		if raw, err := os.ReadFile(p); err == nil {
			var cfg appletConfig
			if json.Unmarshal(raw, &cfg) == nil && cfg.ProjectID != "" {
				return cfg
			}
		}
	}
	return appletConfig{
		ProjectID:           os.Getenv("GCP_PROJECT_ID"),
		FirestoreDatabaseID: "chaoshq-db",
	}
}

func main() {
	ctx := context.Background()
	cfg := loadAppletConfig()
	if cfg.FirestoreDatabaseID == "" {
		cfg.FirestoreDatabaseID = "chaoshq-db"
	}

	tz := os.Getenv("HOUSEHOLD_TZ")
	if tz == "" {
		tz = "America/Detroit"
	}

	srv := &api.Server{
		SyncEngine: synceng.NewDefaultEngine(),
		Vision: intake.VisionConfig{
			APIKey: os.Getenv("GEMINI_API_KEY"),
			Model:  os.Getenv("GEMINI_MODEL"),
		},
		InboundEmailSecret: os.Getenv("INBOUND_EMAIL_SECRET"),
		Timezone:           tz,
		DistDir:            "dist",
	}
	if resendKey := os.Getenv("RESEND_API_KEY"); resendKey != "" {
		srv.EmailSender = &invites.ResendSender{
			APIKey: resendKey,
			From:   os.Getenv("INVITE_FROM_EMAIL"),
		}
	}
	if sid := os.Getenv("TWILIO_ACCOUNT_SID"); sid != "" && os.Getenv("TWILIO_AUTH_TOKEN") != "" && os.Getenv("TWILIO_FROM_NUMBER") != "" {
		srv.SMSSender = &notifications.TwilioSender{
			AccountSID: sid,
			AuthToken:  os.Getenv("TWILIO_AUTH_TOKEN"),
			FromNumber: os.Getenv("TWILIO_FROM_NUMBER"),
		}
	}
	if vapidPub := os.Getenv("VAPID_PUBLIC_KEY"); vapidPub != "" && os.Getenv("VAPID_PRIVATE_KEY") != "" {
		srv.PushSender = &notifications.WebPushSender{
			VAPIDPublicKey:  vapidPub,
			VAPIDPrivateKey: os.Getenv("VAPID_PRIVATE_KEY"),
			Subscriber:      os.Getenv("VAPID_SUBSCRIBER"),
		}
	}

	if cfg.ProjectID != "" {
		if fbApp, err := firebase.NewApp(ctx, &firebase.Config{ProjectID: cfg.ProjectID}); err == nil {
			if authClient, err := fbApp.Auth(ctx); err == nil {
				srv.AuthClient = authClient
			} else {
				log.Printf("warn: firebase auth init skipped: %v", err)
			}
		} else {
			log.Printf("warn: firebase app init skipped: %v", err)
		}

		if db, err := firestore.NewClientWithDatabase(ctx, cfg.ProjectID, cfg.FirestoreDatabaseID); err == nil {
			srv.Store = store.NewFirestoreStore(db)
			defer db.Close()
		} else {
			log.Printf("warn: firestore client init skipped: %v", err)
		}
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	host := "127.0.0.1"
	if os.Getenv("K_SERVICE") != "" {
		host = "0.0.0.0"
	}

	httpServer := &http.Server{
		Addr:              host + ":" + port,
		Handler:           srv.Routes(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	log.Printf("ChaosHQ Go API listening on http://localhost:%s (project=%s db=%s)", port, cfg.ProjectID, cfg.FirestoreDatabaseID)
	if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatalf("server failed: %v", err)
	}
}
