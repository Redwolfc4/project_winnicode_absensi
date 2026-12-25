package handlers

import (
	"fmt"
	"net/http"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/dto"
	"absensiku/internal/service"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/middleware"
)

type TasksHandler struct {
	State *httptransport.AppState
}

func CheckedLink(raw, label string) (string, error) {
	value := strings.TrimSpace(raw)
	ok := value == "" ||
		strings.HasPrefix(value, "https://") ||
		strings.HasPrefix(value, "http://") ||
		strings.HasPrefix(value, "/api/uploads/document/")
	hasCtrl := false
	for _, r := range value {
		if unicode.IsControl(r) {
			hasCtrl = true
			break
		}
	}
	if !ok || utf8.RuneCountInString(value) > 500 || hasCtrl {
		return "", apperror.BadRequest(fmt.Sprintf("%s harus berupa tautan http(s) atau file unggahan (maks 500 karakter)", label))
	}
	return value, nil
}

func (h TasksHandler) ListTasks(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	oid, err := core.ParseObjectID(claims.UserID, "User ID")
	if err != nil {
		return err
	}
	q := domain.ParsePageQuery(c.Queries(), []string{"status"})
	items, total, err := h.State.Services.ListTasks(c.UserContext(), claims.Role, oid, q)
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.TaskListResponse{
		Result:  "success",
		Items:   items,
		Total:   total,
		Page:    q.Page,
		PerPage: q.PerPage,
	})
}

func (h TasksHandler) AddTask(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequireAdmin(claims); err != nil {
		return err
	}
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "tasks.manage"); err != nil {
		return err
	}
	var body dto.AddTaskRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequest("Payload tidak valid")
	}
	linkInput, err := CheckedLink(body.LinkInput, "Lampiran")
	if err != nil {
		return err
	}
	err = h.State.Services.AddTask(c.UserContext(), domain.Task{
		Email:           strings.ToLower(strings.TrimSpace(body.SendToUser)),
		TaskName:        strings.TrimSpace(body.TaskName),
		DescriptionTask: strings.TrimSpace(body.DescriptionTask),
		LinkInput:       linkInput,
		Deadline:        strings.TrimSpace(body.Deadline),
		Status:          "Pending",
		Jobs:            service.CanonicalJob(body.Jobs),
		Departement:     body.Departement,
	})
	if err != nil {
		return err
	}
	return c.Status(http.StatusCreated).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    "Tugas berhasil dibuat",
	})
}

func (h TasksHandler) EditTask(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequireAdmin(claims); err != nil {
		return err
	}
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "tasks.manage"); err != nil {
		return err
	}
	var body dto.EditTaskRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequest("Payload tidak valid")
	}
	oid, err := core.ParseObjectID(body.ID, "ID tugas")
	if err != nil {
		return err
	}
	fields := map[string]any{}
	if body.Status != nil {
		fields["status"] = service.CanonicalTaskStatus(*body.Status)
	}
	if body.TaskName != nil {
		fields["task_name"] = *body.TaskName
	}
	if body.DescriptionTask != nil {
		fields["description_task"] = *body.DescriptionTask
	}
	if body.Deadline != nil {
		fields["deadline"] = *body.Deadline
	}
	if err := h.State.Services.EditTask(c.UserContext(), oid, fields); err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    "Tugas berhasil diperbarui",
	})
}

func (h TasksHandler) ExportTasks(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "export.csv"); err != nil {
		return err
	}
	oid, err := core.ParseObjectID(claims.UserID, "User ID")
	if err != nil {
		return err
	}
	params := c.Queries()
	ids, err := service.ParseExportIDs(params["ids"])
	if err != nil {
		return err
	}
	q := domain.ParsePageQuery(params, []string{"status"})
	table, err := h.State.Services.ExportTaskTable(c.UserContext(), claims.Role, oid, q, ids)
	if err != nil {
		return err
	}
	return service.SendExport(c, table, params["format"], "daftar_tugas")
}

func (h TasksHandler) DeleteTask(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequireAdmin(claims); err != nil {
		return err
	}
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "tasks.manage"); err != nil {
		return err
	}
	var body dto.DeleteTaskRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequest("Payload tidak valid")
	}
	oid, err := core.ParseObjectID(body.ID, "ID tugas")
	if err != nil {
		return err
	}
	if err := h.State.Services.Tasks.DeleteByID(c.UserContext(), oid); err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    "Tugas berhasil dihapus",
	})
}

func (h TasksHandler) BulkDeleteTasks(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequireAdmin(claims); err != nil {
		return err
	}
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "tasks.manage"); err != nil {
		return err
	}
	var body dto.BulkDeleteRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequest("Payload tidak valid")
	}
	ids, err := service.ParseBulkIDs(body.IDs)
	if err != nil {
		return err
	}
	deleted, err := h.State.Services.Tasks.DeleteByIDs(c.UserContext(), ids)
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.BulkDeleteResponse{
		Result:    "success",
		Msg:       fmt.Sprintf("%d tugas dihapus", deleted),
		Deleted:   deleted,
		Requested: len(ids),
	})
}

func (h TasksHandler) UserSubmitTask(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	var body dto.UserSubmitTaskRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequest("Payload tidak valid")
	}
	oid, err := core.ParseObjectID(body.ID, "ID tugas")
	if err != nil {
		return err
	}
	callerID, err := core.ParseObjectID(claims.UserID, "User ID")
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	task, err := h.State.Services.Tasks.FindByID(ctx, oid)
	if err != nil {
		return err
	}
	if task == nil {
		return apperror.BadRequest("Tugas tidak ditemukan")
	}
	callerEmail := ""
	if u, err := h.State.Services.Users.FindByID(ctx, callerID); err == nil && u != nil {
		callerEmail = u.Email
	}
	isOwner := (task.UserID != nil && *task.UserID == callerID) ||
		(task.UserID == nil && callerEmail != "" && task.Email == callerEmail)
	if !isOwner {
		return apperror.Forbidden("Anda tidak memiliki akses ke tugas ini")
	}
	progressLink, err := CheckedLink(body.ProgressLink, "Bukti progres")
	if err != nil {
		return err
	}
	if err := h.State.Services.Tasks.SubmitProgress(ctx, oid, progressLink, strings.TrimSpace(body.ProgressNote)); err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    "Progress tugas berhasil dikirim",
	})
}
