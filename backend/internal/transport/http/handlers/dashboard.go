package handlers

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gofiber/contrib/websocket"
	"github.com/gofiber/fiber/v2"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/data"
	"absensiku/internal/domain"
	"absensiku/internal/dto"
	"absensiku/internal/i18n"
	"absensiku/internal/service"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/middleware"
)

type DashboardHandler struct {
	State *httptransport.AppState
}

func (h DashboardHandler) GetDepartments(c *fiber.Ctx) error {
	if err := middleware.RequireAdmin(middleware.GetClaims(c)); err != nil {
		return err
	}
	items, err := h.State.Services.Users.ListDepartments(c.UserContext())
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.DepartmentsResponse{
		Result: "success",
		Items:  items,
	})
}

func (h DashboardHandler) GetStats(c *fiber.Ctx) error {
	if err := middleware.RequireAdmin(middleware.GetClaims(c)); err != nil {
		return err
	}
	stats, err := h.State.Services.DashboardStats(c.UserContext(), c.Queries())
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(stats)
}

func (h DashboardHandler) StatsSocketPreCheck(c *fiber.Ctx) error {
	if !websocket.IsWebSocketUpgrade(c) {
		return fiber.ErrUpgradeRequired
	}
	if err := middleware.RequireAdmin(middleware.GetClaims(c)); err != nil {
		return err
	}
	c.Locals("ws_queries", c.Queries())
	return c.Next()
}

func (h DashboardHandler) StatsSocket(conn *websocket.Conn) {
	defer conn.Close()
	params, _ := conn.Locals("ws_queries").(map[string]string)
	if params == nil {
		params = map[string]string{}
	}

	ctx, cancel := context.WithTimeout(context.Background(), 600*time.Second)
	defer cancel()

	refreshCh := make(chan struct{}, 1)
	doneCh := make(chan struct{})
	go func() {
		defer close(doneCh)
		for {
			mt, msg, err := conn.ReadMessage()
			if err != nil {
				return
			}
			if mt == websocket.TextMessage && string(msg) == "refresh" {
				select {
				case refreshCh <- struct{}{}:
				default:
				}
			}
		}
	}()

	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()

	last := ""
	force := true
	for {
		stats, err := h.State.Services.DashboardStats(ctx, params)
		if err == nil {
			if raw, err := json.Marshal(stats); err == nil {
				payload := string(raw)
				if force || payload != last {
					if err := conn.WriteMessage(websocket.TextMessage, raw); err != nil {
						return
					}
					last = payload
					force = false
				}
			}
		}

		select {
		case <-ctx.Done():
			return
		case <-doneCh:
			return
		case <-refreshCh:
			force = true
		case <-ticker.C:
		}
	}
}

func (h DashboardHandler) GetDashboard(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	oid, err := core.ParseObjectID(claims.UserID, "label.user_id")
	if err != nil {
		return err
	}
	params := c.Queries()
	q := domain.ParsePageQuery(params, []string{"jobs", "department", "start", "end"})
	includeAdmins := params["scope"] == "all"
	payload, err := h.State.Services.GetDashboard(c.UserContext(), oid, q, includeAdmins)
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(payload)
}

func (h DashboardHandler) PostAbsen(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "absensi.write"); err != nil {
		return err
	}

	form, err := c.MultipartForm()
	if err != nil {
		return apperror.BadRequestKey("common.invalid_form", err)
	}

	firstVal := func(name string) (string, bool) {
		vals := form.Value[name]
		if len(vals) == 0 {
			return "", false
		}
		return vals[0], true
	}

	var userIDField string
	hasUserID := false
	if v, ok := firstVal("user_id"); ok {
		userIDField = v
		hasUserID = true
	}

	var statusHadir any = "1"
	if v, ok := firstVal("status_hadir"); ok {
		var parsed any
		if err := json.Unmarshal([]byte(v), &parsed); err == nil {
			statusHadir = parsed
		} else {
			statusHadir = v
		}
	}

	action, _ := firstVal("action")
	evidence := service.AbsenEvidence{
		ActorID:   claims.UserID,
		ActorRole: claims.Jobs,
	}
	evidence.Note, _ = firstVal("catatan_keluar")
	evidence.LocationName, _ = firstVal("location_name")

	if v, ok := firstVal("latitude"); ok {
		if f, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil {
			evidence.Latitude = &f
		}
	}
	if v, ok := firstVal("longitude"); ok {
		if f, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil {
			evidence.Longitude = &f
		}
	}
	if v, ok := firstVal("accuracy_m"); ok {
		if f, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil {
			evidence.AccuracyM = &f
		}
	}
	if v, ok := firstVal("descriptor"); ok {
		var desc []float64
		if err := json.Unmarshal([]byte(v), &desc); err == nil {
			evidence.Descriptor = desc
		}
	}

	if files := form.File["photo"]; len(files) > 0 {
		dataBytes, err := readMultipartFile(files[0], service.MaxPhotoBytes, "attendance.photo_too_large", "attendance.photo_read_failed")
		if err != nil {
			return err
		}
		evidence.PhotoBytes = dataBytes
	}

	targetIDStr := claims.UserID
	if hasUserID && (claims.Role == 1 || claims.Role == 2) {
		targetIDStr = userIDField
	}
	oid, err := core.ParseObjectID(targetIDStr, "label.user_id")
	if err != nil {
		return err
	}

	payload, err := h.State.Services.RecordAbsen(c.UserContext(), oid, statusHadir, action, evidence)
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(payload)
}

func isAllowedJob(jobs string) bool {
	switch jobs {
	case "Admin", "Sub Admin", "Karyawan", "Magang":
		return true
	default:
		return false
	}
}

func roleForJobs(jobs string) int32 {
	switch jobs {
	case "Admin":
		return 1
	case "Sub Admin":
		return 2
	default:
		return 3
	}
}

func (h DashboardHandler) ensureSuperuserRemains(ctx context.Context) error {
	supers, err := h.State.Services.Users.ListByRole(ctx, 1)
	if err != nil {
		return err
	}
	if len(supers) <= 1 {
		return apperror.ForbiddenKey("dashboard.last_superuser")
	}
	return nil
}

func (h DashboardHandler) AdminAddUser(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequireAdmin(claims); err != nil {
		return err
	}
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "users.manage"); err != nil {
		return err
	}

	var body dto.AdminAddUserRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequestKey("common.invalid_payload")
	}
	nama := strings.TrimSpace(body.Nama)
	if nama == "" {
		return apperror.BadRequestKey("validation.name_required")
	}
	emailLower := strings.ToLower(strings.TrimSpace(body.Email))
	if !core.IsValidEmail(emailLower) {
		return apperror.BadRequestKey("validation.email_invalid")
	}
	if err := core.ValidatePasswordPolicy(body.Password); err != nil {
		return err
	}

	jobs := service.CanonicalJob(body.Jobs)
	if !isAllowedJob(jobs) {
		return apperror.BadRequestKey("dashboard.invalid_jobs")
	}
	role := roleForJobs(jobs)
	if role < claims.Role || (role < 3 && claims.Role != 1) {
		return apperror.ForbiddenKey("dashboard.cannot_create_higher_role")
	}

	ctx := c.UserContext()
	existing, err := h.State.Services.Users.FindByEmail(ctx, emailLower)
	if err != nil {
		return err
	}
	if existing != nil {
		return apperror.BadRequestKey("validation.email_exists")
	}

	startClock := body.WaktuAwalKerja
	if startClock == "" {
		startClock = data.DefaultWorkStart
	}
	endClock := body.WaktuAkhirKerja
	if endClock == "" {
		endClock = data.DefaultWorkEnd
	}

	newUser := domain.User{
		Nama:            nama,
		Email:           emailLower,
		Password:        core.HashPassword(body.Password),
		Departement:     strings.TrimSpace(body.Departement),
		Jobs:            jobs,
		Role:            role,
		PhotoProfile:    data.DefaultAvatarURL,
		NIP:             strings.TrimSpace(body.NIP),
		NIK:             body.NIK,
		NoHP:            body.NoHP,
		Alamat:          body.Alamat,
		AsalSekolah:     body.AsalSekolah,
		MulaiKerja:      body.MulaiKerja,
		AkhirKerja:      body.AkhirKerja,
		WaktuAwalKerja:  startClock,
		WaktuAkhirKerja: endClock,
	}
	if err := service.AssignNewUserRbac(ctx, h.State.Rbac, &newUser); err != nil {
		return err
	}
	createdID, err := h.State.Services.Users.Insert(ctx, newUser)
	if err != nil {
		return err
	}
	actor := h.State.Services.ResolveActor(ctx, claims.UserID, claims.Jobs)
	h.State.Services.RecordActivity(ctx, domain.ActivityEntityUsers, createdID, "created", "", newUser.Jobs, actor, newUser.Departement)
	h.State.Services.Realtime.PublishEntityChange(domain.ActivityEntityUsers, createdID, "created", createdID)
	return c.Status(http.StatusCreated).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    i18n.T(ctx, "dashboard.user_created"),
	})
}

func (h DashboardHandler) AdminEditUser(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequireAdmin(claims); err != nil {
		return err
	}
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "users.manage"); err != nil {
		return err
	}

	var body dto.AdminEditUserRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequestKey("common.invalid_payload")
	}
	oid, err := core.ParseObjectID(body.ID, "label.user_id")
	if err != nil {
		return err
	}

	ctx := c.UserContext()
	target, err := h.State.Services.Users.FindByID(ctx, oid)
	if err != nil {
		return err
	}
	if target == nil {
		return apperror.BadRequestKey("common.user_not_found")
	}
	if target.Role < claims.Role {
		return apperror.ForbiddenKey("dashboard.cannot_edit_higher_role")
	}

	newRole := target.Role
	if body.Jobs != nil {
		canon := service.CanonicalJob(*body.Jobs)
		if !isAllowedJob(canon) {
			return apperror.BadRequestKey("dashboard.invalid_jobs")
		}
		newRole = roleForJobs(canon)
	}
	if newRole < claims.Role || (newRole < 3 && claims.Role != 1) {
		return apperror.ForbiddenKey("dashboard.cannot_promote_higher_role")
	}
	if target.Role == 1 && newRole != 1 {
		if err := h.ensureSuperuserRemains(ctx); err != nil {
			return err
		}
	}

	fields := map[string]any{}
	if newRole != target.Role {
		fields["role"] = newRole
	}
	if body.Nama != nil {
		fields["nama"] = *body.Nama
	}
	if body.Departement != nil {
		fields["departement"] = *body.Departement
	}
	if body.Jobs != nil {
		fields["jobs"] = service.CanonicalJob(*body.Jobs)
	}
	if body.NIK != nil {
		fields["nik"] = *body.NIK
	}
	if body.NoHP != nil {
		fields["no_hp"] = *body.NoHP
	}
	if body.Alamat != nil {
		fields["alamat"] = *body.Alamat
	}
	if body.AsalSekolah != nil {
		fields["asal_sekolah"] = *body.AsalSekolah
	}
	if body.MulaiKerja != nil {
		fields["mulai_kerja"] = *body.MulaiKerja
	}
	if body.AkhirKerja != nil {
		fields["akhir_kerja"] = *body.AkhirKerja
	}
	if body.WaktuAwalKerja != nil {
		fields["waktu_awal_kerja"] = *body.WaktuAwalKerja
	}
	if body.WaktuAkhirKerja != nil {
		fields["waktu_akhir_kerja"] = *body.WaktuAkhirKerja
	}

	mutated := *target
	mutated.Role = newRole
	if v, ok := fields["departement"].(string); ok {
		mutated.Departement = v
	}
	if v, ok := fields["jobs"].(string); ok {
		mutated.Jobs = v
	}
	if err := service.SyncUserRbac(ctx, h.State.Rbac, &mutated); err != nil {
		return err
	}
	if mutated.RoleID != nil {
		fields["role_id"] = *mutated.RoleID
	}
	if mutated.DepartmentID != nil {
		fields["department_id"] = *mutated.DepartmentID
	}

	if err := h.State.Services.Users.UpdateFields(ctx, oid, fields); err != nil {
		return err
	}
	if len(fields) > 0 {
		var changed []string
		for k := range fields {
			if k != "role" && k != "role_id" && k != "department_id" {
				changed = append(changed, k)
			}
		}
		action := "updated"
		fromStatus := ""
		toStatus := ""
		if mutated.Jobs != target.Jobs {
			action = "status_changed"
			fromStatus = target.Jobs
			toStatus = mutated.Jobs
		}
		actor := h.State.Services.ResolveActor(ctx, claims.UserID, claims.Jobs)
		changedNote := strings.Join(changed, ", ")
		h.State.Services.RecordActivity(ctx, domain.ActivityEntityUsers, oid, action, fromStatus, toStatus, actor, changedNote)
		h.State.Services.Realtime.PublishEntityChange(domain.ActivityEntityUsers, oid, action, oid)
		if newRole != target.Role {
			h.State.Services.Realtime.SendToUser(oid, service.RealtimeEvent{Type: "rbac_changed", Action: "role_changed"})
		}
		if oid != claims.UserID {
			detailMsg := changedNote
			if fromStatus != "" && toStatus != "" {
				detailMsg = fromStatus + " → " + toStatus
			}
			h.State.Services.EnqueueUserNotification(oid, "Data Akun Diperbarui", detailMsg+" · oleh "+actor.Name)
		}
	}
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    i18n.T(ctx, "dashboard.user_updated"),
	})
}

func (h DashboardHandler) AdminDeleteUser(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequireAdmin(claims); err != nil {
		return err
	}
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "users.manage"); err != nil {
		return err
	}
	oid, err := core.ParseObjectID(c.Params("id"), "label.user_id")
	if err != nil {
		return err
	}
	callerID, err := core.ParseObjectID(claims.UserID, "label.user_id")
	if err != nil {
		return err
	}
	if callerID == oid {
		return apperror.ForbiddenKey("dashboard.cannot_delete_self")
	}

	ctx := c.UserContext()
	target, err := h.State.Services.Users.FindByID(ctx, oid)
	if err != nil {
		return err
	}
	if target == nil {
		return apperror.BadRequestKey("common.user_not_found")
	}
	if target.Role < claims.Role {
		return apperror.ForbiddenKey("dashboard.cannot_delete_higher_role")
	}
	if target.Role == 1 {
		if err := h.ensureSuperuserRemains(ctx); err != nil {
			return err
		}
	}
	if err := h.State.Services.Users.DeleteByID(ctx, oid); err != nil {
		return err
	}
	h.State.Services.Realtime.PublishEntityChange(domain.ActivityEntityUsers, oid, "deleted", "")
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    i18n.T(ctx, "dashboard.user_deleted"),
	})
}

func (h DashboardHandler) ExportUsers(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequireAdmin(claims); err != nil {
		return err
	}
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "export.csv"); err != nil {
		return err
	}
	params := c.Queries()
	ids, err := service.ParseExportIDs(params["ids"])
	if err != nil {
		return err
	}
	q := domain.ParsePageQuery(params, []string{"jobs", "department", "start", "end"})
	includeAdmins := params["scope"] == "all"
	table, err := h.State.Services.ExportUserTable(c.UserContext(), claims.Role, includeAdmins, q, ids)
	if err != nil {
		return err
	}
	return service.SendExport(c, table, params["format"], "data_karyawan_magang")
}

func (h DashboardHandler) BulkDeleteUsers(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequireAdmin(claims); err != nil {
		return err
	}
	var body dto.BulkDeleteRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequestKey("common.invalid_payload")
	}
	requested, err := service.ParseBulkIDs(body.IDs)
	if err != nil {
		return err
	}
	callerID, err := core.ParseObjectID(claims.UserID, "label.user_id")
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	targets, err := h.State.Services.Users.FindByIDs(ctx, requested)
	if err != nil {
		return err
	}
	var eligible, superEligible []string
	for _, t := range targets {
		if t.ID == callerID || t.Role < claims.Role {
			continue
		}
		if t.Role == 1 {
			superEligible = append(superEligible, t.ID)
		} else {
			eligible = append(eligible, t.ID)
		}
	}
	if len(superEligible) > 0 {
		supers, err := h.State.Services.Users.ListByRole(ctx, 1)
		if err != nil {
			return err
		}
		deletable := len(supers) - 1
		if deletable < 0 {
			deletable = 0
		}
		if deletable > len(superEligible) {
			deletable = len(superEligible)
		}
		eligible = append(eligible, superEligible[:deletable]...)
	}
	deleted, err := h.State.Services.Users.DeleteByIDs(ctx, eligible)
	if err != nil {
		return err
	}
	if deleted > 0 {
		h.State.Services.Realtime.PublishEntityChange(domain.ActivityEntityUsers, "", "bulk_deleted", "")
	}
	return c.Status(http.StatusOK).JSON(dto.BulkDeleteResponse{
		Result:    "success",
		Msg:       i18n.T(ctx, "dashboard.users_bulk_deleted", deleted),
		Deleted:   deleted,
		Requested: len(requested),
	})
}
