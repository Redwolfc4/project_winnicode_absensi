package service_test

import (
	"context"
	"testing"

	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/service"
)

func TestActivityHelpersAndValidation(t *testing.T) {
	t.Run("Positive/AttendanceStatusTextAndValidEntities", func(t *testing.T) {
		cases := []struct {
			in   any
			want string
		}{
			{in: int32(1), want: "Hadir"},
			{in: "2", want: "Telat"},
			{in: int32(3), want: "Tidak Hadir"},
			{in: int32(0), want: "Tidak Hadir"},
			{in: "4", want: "Libur"},
		}
		for _, tc := range cases {
			if got := service.AttendanceStatusText(tc.in); got != tc.want {
				t.Fatalf("AttendanceStatusText(%v) = %q, want %q", tc.in, got, tc.want)
			}
		}
		for _, entity := range []string{
			domain.ActivityEntityTasks,
			domain.ActivityEntityAttendance,
			domain.ActivityEntitySupport,
			domain.ActivityEntityUsers,
		} {
			if !domain.IsValidActivityEntity(entity) {
				t.Fatalf("expected entity %q to be valid", entity)
			}
		}
	})

	t.Run("Negative/UnknownStatusAndEntity", func(t *testing.T) {
		if got := service.AttendanceStatusText(nil); got != "" {
			t.Fatalf("expected empty text for nil status, got %q", got)
		}
		for _, bad := range []string{"", "notifications", "sessions", "tasks;drop"} {
			if domain.IsValidActivityEntity(bad) {
				t.Fatalf("expected entity %q to be invalid", bad)
			}
		}
	})
}

func TestActivityServiceGuards(t *testing.T) {
	svc := &service.AppServices{}
	ctx := context.Background()

	t.Run("Positive/NilRepoRecordAndActorFallback", func(t *testing.T) {
		actor := svc.ResolveActor(ctx, "", "Admin")
		if actor.Name != "Admin" || actor.Role != "Admin" {
			t.Fatalf("unexpected fallback actor: %+v", actor)
		}
		svc.RecordActivity(ctx, domain.ActivityEntityTasks, core.NewObjectIDHex(), "created", "", "Pending", actor, "smoke")
	})

	t.Run("Negative/InvalidEntityIDAndStaffRestrictions", func(t *testing.T) {
		validID := core.NewObjectIDHex()
		otherID := core.NewObjectIDHex()

		if _, err := svc.ListEntityTimeline(ctx, validID, 1, "unknown_table", validID); err == nil {
			t.Fatal("expected error for invalid entity type")
		}
		if _, err := svc.ListEntityTimeline(ctx, validID, 1, domain.ActivityEntityTasks, "not-hex"); err == nil {
			t.Fatal("expected error for invalid object id")
		}
		if _, err := svc.ListEntityTimeline(ctx, validID, 3, domain.ActivityEntityUsers, otherID); err == nil {
			t.Fatal("expected staff user to be blocked from viewing another user's timeline")
		}
		if _, err := svc.ListEntityTimeline(ctx, validID, 3, domain.ActivityEntitySupport, otherID); err == nil {
			t.Fatal("expected staff user to be blocked from viewing support ticket timelines")
		}
	})
}

