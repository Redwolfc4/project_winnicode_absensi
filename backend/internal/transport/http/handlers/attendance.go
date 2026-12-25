package handlers

import (
	"net/http"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/dto"
	"absensiku/internal/i18n"
	"absensiku/internal/service"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/middleware"
)

type AttendanceHandler struct {
	State *httptransport.AppState
}

func (h AttendanceHandler) ListAttendance(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	oid, err := core.ParseObjectID(claims.UserID, "label.user_id")
	if err != nil {
		return err
	}
	q := domain.ParsePageQuery(c.Queries(), []string{"status", "jobs", "department", "tanggal_from", "tanggal_to"})
	items, total, err := h.State.Services.ListAttendance(c.UserContext(), claims.Role, oid, q)
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.AttendanceListResponse{
		Result:  "success",
		Items:   items,
		Total:   total,
		Page:    q.Page,
		PerPage: q.PerPage,
	})
}

func (h AttendanceHandler) ExportAttendance(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "export.csv"); err != nil {
		return err
	}
	oid, err := core.ParseObjectID(claims.UserID, "label.user_id")
	if err != nil {
		return err
	}
	params := c.Queries()
	ids, err := service.ParseExportIDs(params["ids"])
	if err != nil {
		return err
	}
	q := domain.ParsePageQuery(params, []string{"status", "jobs", "department", "tanggal_from", "tanggal_to"})
	table, err := h.State.Services.ExportAttendanceTable(c.UserContext(), claims.Role, oid, q, ids)
	if err != nil {
		return err
	}
	return service.SendExport(c, table, params["format"], "riwayat_kehadiran")
}

func (h AttendanceHandler) BulkDeleteAttendance(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequireAdmin(claims); err != nil {
		return err
	}
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "riwayat.manage"); err != nil {
		return err
	}
	var body dto.BulkDeleteRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequestKey("common.invalid_payload")
	}
	ids, err := service.ParseBulkIDs(body.IDs)
	if err != nil {
		return err
	}
	deleted, err := h.State.Services.Attendance.DeleteByIDs(c.UserContext(), ids)
	if err != nil {
		return err
	}
	if deleted > 0 {
		h.State.Services.Realtime.PublishEntityChange(domain.ActivityEntityAttendance, "", "bulk_deleted", "")
	}
	return c.Status(http.StatusOK).JSON(dto.BulkDeleteResponse{
		Result:    "success",
		Msg:       i18n.T(c.UserContext(), "attendance.bulk_deleted", deleted),
		Deleted:   deleted,
		Requested: len(ids),
	})
}

func (h AttendanceHandler) EditAttendance(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequireAdmin(claims); err != nil {
		return err
	}
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "riwayat.manage"); err != nil {
		return err
	}
	var body dto.EditAttendanceRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequestKey("common.invalid_payload")
	}
	oid, err := core.ParseObjectID(body.ID, "label.attendance_id")
	if err != nil {
		return err
	}
	status, ok := service.AttendanceStatusCode(body.StatusHadir)
	if !ok {
		return apperror.BadRequestKey("attendance.invalid_status")
	}
	ctx := c.UserContext()
	prevAtt, _ := h.State.Services.Attendance.FindByID(ctx, oid)
	if err := h.State.Services.Attendance.UpdateStatus(ctx, oid, status); err != nil {
		return err
	}
	fromStatus := ""
	ownerID := ""
	tanggalLabel := ""
	if prevAtt != nil {
		fromStatus = service.AttendanceStatusText(prevAtt.StatusHadir)
		ownerID = prevAtt.UserID
		tanggalLabel = prevAtt.TanggalHadir
	}
	toStatus := service.AttendanceStatusText(status)
	actor := h.State.Services.ResolveActor(ctx, claims.UserID, claims.Jobs)
	h.State.Services.RecordActivity(ctx, domain.ActivityEntityAttendance, oid, "status_changed", fromStatus, toStatus, actor, "")
	h.State.Services.Realtime.PublishEntityChange(domain.ActivityEntityAttendance, oid, "status_changed", ownerID)
	if ownerID != "" && ownerID != claims.UserID {
		h.State.Services.EnqueueUserNotification(ownerID, "Status Kehadiran Diperbarui", tanggalLabel+": "+fromStatus+" → "+toStatus+" · oleh "+actor.Name)
	}
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    i18n.T(ctx, "attendance.updated"),
	})
}

func (h AttendanceHandler) DeleteAttendance(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequireAdmin(claims); err != nil {
		return err
	}
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "riwayat.manage"); err != nil {
		return err
	}
	var body dto.DeleteAttendanceRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequestKey("common.invalid_payload")
	}
	oid, err := core.ParseObjectID(body.ID, "label.attendance_id")
	if err != nil {
		return err
	}
	if err := h.State.Services.Attendance.DeleteByID(c.UserContext(), oid); err != nil {
		return err
	}
	h.State.Services.Realtime.PublishEntityChange(domain.ActivityEntityAttendance, oid, "deleted", "")
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    i18n.T(c.UserContext(), "attendance.deleted"),
	})
}
