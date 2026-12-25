package seed

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/data"
	"absensiku/internal/domain"
	"absensiku/internal/service"
)

// 🕒 seedActivityLogs backfills initial timeline journeys for seeded entities that do not yet have logs.
func seedActivityLogs(ctx context.Context, pool *pgxpool.Pool, svc *service.AppServices, userByEmail map[string]domain.User) (int, error) {
	if svc == nil || svc.Activity == nil {
		return 0, nil
	}
	adminActor := service.ActivityActor{
		Name:  "admin",
		Email: data.DefaultAdminEmail,
		Role:  "Admin",
	}
	if admin, ok := userByEmail[data.DefaultAdminEmail]; ok {
		adminActor = service.ActivityActor{
			ID:    admin.ID,
			Name:  admin.Nama,
			Email: admin.Email,
			Role:  admin.Jobs,
		}
	}

	created := 0
	baseTime := time.Now().UTC().Add(-48 * time.Hour)

	insertSeedEvent := func(e domain.ActivityLog) error {
		if err := svc.Activity.Record(ctx, e); err != nil {
			return err
		}
		created++
		return nil
	}

	// 👤 Users
	userRows, err := pool.Query(ctx, `SELECT id, nama, email, jobs, departement FROM users ORDER BY id ASC`)
	if err != nil {
		return created, apperror.Internal(err)
	}
	type userSnap struct{ id, nama, email, jobs, dept string }
	var users []userSnap
	for userRows.Next() {
		var u userSnap
		if err := userRows.Scan(&u.id, &u.nama, &u.email, &u.jobs, &u.dept); err != nil {
			userRows.Close()
			return created, apperror.Internal(err)
		}
		users = append(users, u)
	}
	userRows.Close()

	for i, u := range users {
		exists, err := svc.Activity.ExistsForEntity(ctx, domain.ActivityEntityUsers, u.id)
		if err != nil {
			return created, err
		}
		if exists {
			continue
		}
		if err := insertSeedEvent(domain.ActivityLog{
			EntityType: domain.ActivityEntityUsers,
			EntityID:   u.id,
			Action:     "created",
			ToStatus:   u.jobs,
			ActorID:    adminActor.ID,
			ActorName:  adminActor.Name,
			ActorEmail: adminActor.Email,
			ActorRole:  adminActor.Role,
			Note:       u.dept,
			CreatedAt:  baseTime.Add(time.Duration(i) * time.Minute),
		}); err != nil {
			return created, err
		}
	}

	// 📋 Tasks
	taskRows, err := pool.Query(ctx, `SELECT id, email, task_name, status, progress_note FROM tasks ORDER BY id ASC`)
	if err != nil {
		return created, apperror.Internal(err)
	}
	type taskSnap struct{ id, email, name, status, note string }
	var tasks []taskSnap
	for taskRows.Next() {
		var t taskSnap
		if err := taskRows.Scan(&t.id, &t.email, &t.name, &t.status, &t.note); err != nil {
			taskRows.Close()
			return created, apperror.Internal(err)
		}
		tasks = append(tasks, t)
	}
	taskRows.Close()

	for i, t := range tasks {
		exists, err := svc.Activity.ExistsForEntity(ctx, domain.ActivityEntityTasks, t.id)
		if err != nil {
			return created, err
		}
		if exists {
			continue
		}
		t0 := baseTime.Add(time.Duration(i+1) * time.Hour)
		if err := insertSeedEvent(domain.ActivityLog{
			EntityType: domain.ActivityEntityTasks,
			EntityID:   t.id,
			Action:     "created",
			ToStatus:   "Pending",
			ActorID:    adminActor.ID,
			ActorName:  adminActor.Name,
			ActorEmail: adminActor.Email,
			ActorRole:  adminActor.Role,
			Note:       t.name,
			CreatedAt:  t0,
		}); err != nil {
			return created, err
		}

		stage := service.TaskWorkflowStep(t.status)
		if stage >= 2 {
			owner := adminActor
			if u, ok := userByEmail[t.email]; ok {
				owner = service.ActivityActor{ID: u.ID, Name: u.Nama, Email: u.Email, Role: u.Jobs}
			}
			if err := insertSeedEvent(domain.ActivityLog{
				EntityType: domain.ActivityEntityTasks,
				EntityID:   t.id,
				Action:     "progress_submitted",
				FromStatus: "Pending",
				ToStatus:   "Submitted",
				ActorID:    owner.ID,
				ActorName:  owner.Name,
				ActorEmail: owner.Email,
				ActorRole:  owner.Role,
				Note:       t.note,
				CreatedAt:  t0.Add(2 * time.Hour),
			}); err != nil {
				return created, err
			}
		}
		if stage >= 3 {
			if err := insertSeedEvent(domain.ActivityLog{
				EntityType: domain.ActivityEntityTasks,
				EntityID:   t.id,
				Action:     "advanced",
				FromStatus: "Submitted",
				ToStatus:   "Diterima",
				ActorID:    adminActor.ID,
				ActorName:  adminActor.Name,
				ActorEmail: adminActor.Email,
				ActorRole:  adminActor.Role,
				CreatedAt:  t0.Add(5 * time.Hour),
			}); err != nil {
				return created, err
			}
		}
		if stage >= 4 {
			if err := insertSeedEvent(domain.ActivityLog{
				EntityType: domain.ActivityEntityTasks,
				EntityID:   t.id,
				Action:     "advanced",
				FromStatus: "Diterima",
				ToStatus:   "Selesai",
				ActorID:    adminActor.ID,
				ActorName:  adminActor.Name,
				ActorEmail: adminActor.Email,
				ActorRole:  adminActor.Role,
				CreatedAt:  t0.Add(8 * time.Hour),
			}); err != nil {
				return created, err
			}
		}
	}

	// 📅 Attendance
	attRows, err := pool.Query(ctx, `
		SELECT a.id, a.user_id, coalesce(u.nama, ''), coalesce(u.email, ''), coalesce(u.jobs, ''),
		       a.status_hadir #>> '{}', a.waktu_keluar, a.location_status, a.catatan_keluar
		FROM absen_magang a
		LEFT JOIN users u ON u.id = a.user_id
		ORDER BY a.id ASC
	`)
	if err != nil {
		return created, apperror.Internal(err)
	}
	type attSnap struct {
		id, uid, nama, email, jobs, statusRaw, waktuKeluar, loc, note string
	}
	var atts []attSnap
	for attRows.Next() {
		var a attSnap
		if err := attRows.Scan(&a.id, &a.uid, &a.nama, &a.email, &a.jobs, &a.statusRaw, &a.waktuKeluar, &a.loc, &a.note); err != nil {
			attRows.Close()
			return created, apperror.Internal(err)
		}
		atts = append(atts, a)
	}
	attRows.Close()

	for i, a := range atts {
		exists, err := svc.Activity.ExistsForEntity(ctx, domain.ActivityEntityAttendance, a.id)
		if err != nil {
			return created, err
		}
		if exists {
			continue
		}
		t0 := baseTime.Add(time.Duration(i+1) * 30 * time.Minute)
		statusText := service.AttendanceStatusText(a.statusRaw)
		if err := insertSeedEvent(domain.ActivityLog{
			EntityType: domain.ActivityEntityAttendance,
			EntityID:   a.id,
			Action:     "checked_in",
			ToStatus:   statusText,
			ActorID:    a.uid,
			ActorName:  a.nama,
			ActorEmail: a.email,
			ActorRole:  a.jobs,
			Note:       a.loc,
			CreatedAt:  t0,
		}); err != nil {
			return created, err
		}
		if a.waktuKeluar != "" {
			if err := insertSeedEvent(domain.ActivityLog{
				EntityType: domain.ActivityEntityAttendance,
				EntityID:   a.id,
				Action:     "checked_out",
				FromStatus: statusText,
				ToStatus:   statusText,
				ActorID:    a.uid,
				ActorName:  a.nama,
				ActorEmail: a.email,
				ActorRole:  a.jobs,
				Note:       a.note,
				CreatedAt:  t0.Add(8 * time.Hour),
			}); err != nil {
				return created, err
			}
		}
	}

	// 🎫 Support Tickets
	supRows, err := pool.Query(ctx, `SELECT id, no_ticket, name, email, status, created_at FROM faq ORDER BY id ASC`)
	if err != nil {
		return created, apperror.Internal(err)
	}
	type supSnap struct{ id, ticket, name, email, status, createdAt string }
	var faqs []supSnap
	for supRows.Next() {
		var f supSnap
		if err := supRows.Scan(&f.id, &f.ticket, &f.name, &f.email, &f.status, &f.createdAt); err != nil {
			supRows.Close()
			return created, apperror.Internal(err)
		}
		faqs = append(faqs, f)
	}
	supRows.Close()

	for _, f := range faqs {
		exists, err := svc.Activity.ExistsForEntity(ctx, domain.ActivityEntitySupport, f.id)
		if err != nil {
			return created, err
		}
		if exists {
			continue
		}
		t0 := core.NowJakarta().UTC()
		if parsed, err := time.ParseInLocation("2006-01-02 15:04:05", f.createdAt, core.JakartaLocation()); err == nil {
			t0 = parsed.UTC()
		}
		if err := insertSeedEvent(domain.ActivityLog{
			EntityType: domain.ActivityEntitySupport,
			EntityID:   f.id,
			Action:     "created",
			ToStatus:   "Menunggu",
			ActorName:  f.name,
			ActorEmail: f.email,
			ActorRole:  "Pelapor",
			Note:       f.ticket,
			CreatedAt:  t0,
		}); err != nil {
			return created, err
		}
		if f.status == "Diproses" || f.status == "Selesai" {
			if err := insertSeedEvent(domain.ActivityLog{
				EntityType: domain.ActivityEntitySupport,
				EntityID:   f.id,
				Action:     "status_changed",
				FromStatus: "Menunggu",
				ToStatus:   "Diproses",
				ActorID:    adminActor.ID,
				ActorName:  adminActor.Name,
				ActorEmail: adminActor.Email,
				ActorRole:  adminActor.Role,
				CreatedAt:  t0.Add(2 * time.Hour),
			}); err != nil {
				return created, err
			}
		}
		if f.status == "Selesai" {
			if err := insertSeedEvent(domain.ActivityLog{
				EntityType: domain.ActivityEntitySupport,
				EntityID:   f.id,
				Action:     "status_changed",
				FromStatus: "Diproses",
				ToStatus:   "Selesai",
				ActorID:    adminActor.ID,
				ActorName:  adminActor.Name,
				ActorEmail: adminActor.Email,
				ActorRole:  adminActor.Role,
				CreatedAt:  t0.Add(5 * time.Hour),
			}); err != nil {
				return created, err
			}
		}
	}

	return created, nil
}
