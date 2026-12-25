package handlers

import (
	"net/http"
	"strings"
	"unicode"
	"unicode/utf8"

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
		var arg any = label
		if strings.HasPrefix(label, "label.") {
			arg = i18n.KeyArg(label)
		}
		return "", apperror.BadRequestKey("validation.link_invalid", arg)
	}
	return value, nil
}

func (h TasksHandler) ListTasks(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	oid, err := core.ParseObjectID(claims.UserID, "label.user_id")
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
		return apperror.BadRequestKey("common.invalid_payload")
	}
	linkInput, err := CheckedLink(body.LinkInput, "label.attachment")
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	actor := h.State.Services.ResolveActor(ctx, claims.UserID, claims.Jobs)
	err = h.State.Services.AddTask(ctx, domain.Task{
		Email:           strings.ToLower(strings.TrimSpace(body.SendToUser)),
		TaskName:        strings.TrimSpace(body.TaskName),
		DescriptionTask: strings.TrimSpace(body.DescriptionTask),
		LinkInput:       linkInput,
		Deadline:        strings.TrimSpace(body.Deadline),
		Status:          "Pending",
		Jobs:            service.CanonicalJob(body.Jobs),
		Departement:     body.Departement,
	}, actor)
	if err != nil {
		return err
	}
	return c.Status(http.StatusCreated).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    i18n.T(ctx, "task.created"),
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
		return apperror.BadRequestKey("common.invalid_payload")
	}
	oid, err := core.ParseObjectID(body.ID, "label.task_id")
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	prevTask, _ := h.State.Services.Tasks.FindByID(ctx, oid)
	fields := map[string]any{}
	var newStatus string
	var changedFields []string
	if body.Status != nil {
		canonStatus, err := service.ValidateTaskStatus(*body.Status)
		if err != nil {
			return err
		}
		fields["status"] = canonStatus
		newStatus = canonStatus
		changedFields = append(changedFields, "status")
	}
	if body.TaskName != nil {
		fields["task_name"] = *body.TaskName
		changedFields = append(changedFields, "judul")
	}
	if body.DescriptionTask != nil {
		fields["description_task"] = *body.DescriptionTask
		changedFields = append(changedFields, "deskripsi")
	}
	if body.Deadline != nil {
		fields["deadline"] = *body.Deadline
		changedFields = append(changedFields, "deadline")
	}
	if err := h.State.Services.EditTask(ctx, oid, fields); err != nil {
		return err
	}
	if len(changedFields) > 0 {
		prevStatus := ""
		taskName := ""
		if prevTask != nil {
			prevStatus = prevTask.Status
			taskName = prevTask.TaskName
		}
		action := "updated"
		toStatus := prevStatus
		if newStatus != "" && newStatus != prevStatus {
			action = "status_changed"
			toStatus = newStatus
		}
		actor := h.State.Services.ResolveActor(ctx, claims.UserID, claims.Jobs)
		h.State.Services.RecordActivity(ctx, domain.ActivityEntityTasks, oid, action, prevStatus, toStatus, actor, strings.Join(changedFields, ", "))
		targetUID := h.State.Services.ResolveTaskTargetUserID(ctx, prevTask)
		h.State.Services.Realtime.PublishEntityChange(domain.ActivityEntityTasks, oid, action, targetUID)
		if targetUID != "" && targetUID != claims.UserID {
			h.State.Services.EnqueueUserNotification(targetUID, "Tugas Diperbarui: "+taskName, strings.Join(changedFields, ", ")+" · oleh "+actor.Name)
		}
	}
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    i18n.T(ctx, "task.updated"),
	})
}

func (h TasksHandler) ExportTasks(c *fiber.Ctx) error {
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
		return apperror.BadRequestKey("common.invalid_payload")
	}
	oid, err := core.ParseObjectID(body.ID, "label.task_id")
	if err != nil {
		return err
	}
	if err := h.State.Services.Tasks.DeleteByID(c.UserContext(), oid); err != nil {
		return err
	}
	h.State.Services.Realtime.PublishEntityChange(domain.ActivityEntityTasks, oid, "deleted", "")
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    i18n.T(c.UserContext(), "task.deleted"),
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
		return apperror.BadRequestKey("common.invalid_payload")
	}
	ids, err := service.ParseBulkIDs(body.IDs)
	if err != nil {
		return err
	}
	deleted, err := h.State.Services.Tasks.DeleteByIDs(c.UserContext(), ids)
	if err != nil {
		return err
	}
	if deleted > 0 {
		h.State.Services.Realtime.PublishEntityChange(domain.ActivityEntityTasks, "", "bulk_deleted", "")
	}
	return c.Status(http.StatusOK).JSON(dto.BulkDeleteResponse{
		Result:    "success",
		Msg:       i18n.T(c.UserContext(), "task.bulk_deleted", deleted),
		Deleted:   deleted,
		Requested: len(ids),
	})
}

func (h TasksHandler) UserSubmitTask(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	var body dto.UserSubmitTaskRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequestKey("common.invalid_payload")
	}
	oid, err := core.ParseObjectID(body.ID, "label.task_id")
	if err != nil {
		return err
	}
	callerID, err := core.ParseObjectID(claims.UserID, "label.user_id")
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	task, err := h.State.Services.Tasks.FindByID(ctx, oid)
	if err != nil {
		return err
	}
	if task == nil {
		return apperror.BadRequestKey("task.not_found")
	}
	if service.CanonicalTaskStatus(task.Status) == "Selesai" {
		return apperror.BadRequestKey("task.already_completed")
	}
	callerEmail := ""
	if u, err := h.State.Services.Users.FindByID(ctx, callerID); err == nil && u != nil {
		callerEmail = u.Email
	}
	isOwner := (task.UserID != nil && *task.UserID == callerID) ||
		(task.UserID == nil && callerEmail != "" && task.Email == callerEmail)
	if !isOwner {
		return apperror.ForbiddenKey("task.forbidden")
	}
	progressLink, err := CheckedLink(body.ProgressLink, "label.progress_proof")
	if err != nil {
		return err
	}
	progressNote := strings.TrimSpace(body.ProgressNote)
	if err := h.State.Services.Tasks.SubmitProgress(ctx, oid, progressLink, progressNote); err != nil {
		return err
	}
	actor := h.State.Services.ResolveActor(ctx, callerID, claims.Jobs)
	note := progressNote
	if note == "" {
		note = progressLink
	}
	h.State.Services.RecordActivity(ctx, domain.ActivityEntityTasks, oid, "progress_submitted", task.Status, "Submitted", actor, note)
	h.State.Services.Realtime.PublishEntityChange(domain.ActivityEntityTasks, oid, "progress_submitted", callerID)
	h.State.Services.EnqueueAdminNotification(ctx, callerID, "Progres Tugas Dikirim: "+task.TaskName, actor.Name+" mengirimkan progres ("+task.Status+" → Submitted)")
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    i18n.T(ctx, "task.progress_submitted"),
	})
}

func (h TasksHandler) AdvanceTask(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequireAdmin(claims); err != nil {
		return err
	}
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "tasks.manage"); err != nil {
		return err
	}
	var body dto.AdvanceTaskRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequestKey("common.invalid_payload")
	}
	oid, err := core.ParseObjectID(body.ID, "label.task_id")
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	actor := h.State.Services.ResolveActor(ctx, claims.UserID, claims.Jobs)
	nextStatus, nextStep, err := h.State.Services.AdvanceTaskWorkflow(ctx, oid, actor)
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.TaskWorkflowResponse{
		Result:     "success",
		Msg:        i18n.T(ctx, "task.advanced", nextStatus),
		Status:     nextStatus,
		Step:       nextStep,
		TotalSteps: len(service.TaskWorkflowSteps),
	})
}
