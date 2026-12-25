package service_test

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/service"
)

func readEvent(t *testing.T, ch <-chan []byte) (service.RealtimeEvent, bool) {
	t.Helper()
	select {
	case raw, ok := <-ch:
		if !ok {
			return service.RealtimeEvent{}, false
		}
		var ev service.RealtimeEvent
		if err := json.Unmarshal(raw, &ev); err != nil {
			t.Fatalf("failed to unmarshal realtime event: %v", err)
		}
		return ev, true
	case <-time.After(100 * time.Millisecond):
		return service.RealtimeEvent{}, false
	}
}

func TestRealtimeHubRoutingAndIsolation(t *testing.T) {
	hub := service.NewRealtimeHub()
	adminID := core.NewObjectIDHex()
	ownerID := core.NewObjectIDHex()
	otherID := core.NewObjectIDHex()

	adminClient, adminCh := hub.Register(adminID, 1)
	ownerClient, ownerCh := hub.Register(ownerID, 3)
	otherClient, otherCh := hub.Register(otherID, 3)
	defer func() {
		hub.Unregister(adminClient)
		hub.Unregister(ownerClient)
		hub.Unregister(otherClient)
	}()

	t.Run("Positive/TargetedEntityChangeAndNotification", func(t *testing.T) {
		taskID := core.NewObjectIDHex()
		hub.PublishEntityChange(domain.ActivityEntityTasks, taskID, "advanced", ownerID)

		evAdmin, ok := readEvent(t, adminCh)
		if !ok || evAdmin.Type != "entity_changed" || evAdmin.EntityType != domain.ActivityEntityTasks || evAdmin.EntityID != taskID {
			t.Fatalf("admin should receive task entity change, got ok=%v ev=%+v", ok, evAdmin)
		}
		evOwner, ok := readEvent(t, ownerCh)
		if !ok || evOwner.EntityID != taskID || evOwner.Action != "advanced" {
			t.Fatalf("owner should receive task entity change, got ok=%v ev=%+v", ok, evOwner)
		}
		if evOther, ok := readEvent(t, otherCh); ok {
			t.Fatalf("unrelated staff should not receive owner's task change, got %+v", evOther)
		}

		hub.SendToUser(ownerID, service.RealtimeEvent{Type: "notification", Action: "created"})
		evNotif, ok := readEvent(t, ownerCh)
		if !ok || evNotif.Type != "notification" {
			t.Fatalf("expected notification event for owner, got ok=%v ev=%+v", ok, evNotif)
		}
	})

	t.Run("Positive/SupportTicketAdminsOnly", func(t *testing.T) {
		faqID := core.NewObjectIDHex()
		hub.PublishEntityChange(domain.ActivityEntitySupport, faqID, "created", ownerID)

		if evAdmin, ok := readEvent(t, adminCh); !ok || evAdmin.EntityType != domain.ActivityEntitySupport {
			t.Fatalf("admin should receive support event, got ok=%v ev=%+v", ok, evAdmin)
		}
		if evOwner, ok := readEvent(t, ownerCh); ok {
			t.Fatalf("staff must not receive support admin broadcast, got %+v", evOwner)
		}
	})

	t.Run("Negative/NilSafetyAndMissingTargetNoPanic", func(t *testing.T) {
		var nilHub *service.RealtimeHub
		nilHub.PublishEntityChange(domain.ActivityEntityTasks, core.NewObjectIDHex(), "created", ownerID)
		nilHub.SendToUser(ownerID, service.RealtimeEvent{Type: "notification"})
		nilHub.BroadcastToAll(service.RealtimeEvent{Type: "rbac_changed"})
		nilHub.Unregister(nil)

		hub.SendToUser("", service.RealtimeEvent{Type: "notification"})
		if _, ok := readEvent(t, otherCh); ok {
			t.Fatal("empty target user should not broadcast")
		}

		svc := &service.AppServices{}
		svc.EnqueueUserNotification("", "Empty", "Body")
		svc.EnqueueAdminNotification(context.Background(), adminID, "Title", "Body")
	})
}

