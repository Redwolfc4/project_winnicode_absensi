package service

import (
	"context"
	"strings"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/dto"
)

// TaskWorkflowSteps defines the sequential 4-stage pipeline for task progress.
var TaskWorkflowSteps = []string{"Pending", "Submitted", "Diterima", "Selesai"}

// TaskWorkflowIndex returns the 0-based index of status in TaskWorkflowSteps, or -1 if unknown.
func TaskWorkflowIndex(status string) int {
	canon := CanonicalTaskStatus(status)
	for i, s := range TaskWorkflowSteps {
		if s == canon {
			return i
		}
	}
	return -1
}

// TaskWorkflowStep returns the 1-based stage index (1..4), defaulting to 1 for legacy/empty values.
func TaskWorkflowStep(status string) int {
	if idx := TaskWorkflowIndex(status); idx >= 0 {
		return idx + 1
	}
	return 1
}

// ValidateTaskStatus ensures status maps to a recognized workflow stage.
func ValidateTaskStatus(status string) (string, error) {
	canon := CanonicalTaskStatus(status)
	if TaskWorkflowIndex(canon) < 0 {
		return "", apperror.BadRequestKey("task.invalid_status")
	}
	return canon, nil
}

// NextTaskStatus advances a task stage by exactly +1 step along TaskWorkflowSteps.
func NextTaskStatus(current string) (string, int, error) {
	idx := TaskWorkflowIndex(current)
	if idx < 0 {
		idx = 0
	}
	if idx >= len(TaskWorkflowSteps)-1 {
		return "", len(TaskWorkflowSteps), apperror.BadRequestKey("task.already_completed")
	}
	next := TaskWorkflowSteps[idx+1]
	return next, idx + 2, nil
}

func (s *AppServices) ListTasks(ctx context.Context, role int32, userID string, q domain.PageQuery) ([]dto.TaskItemResponse, int64, error) {
	var onlyUserID, onlyEmail string
	if role == 3 {
		onlyUserID = userID
		if u, err := s.Users.FindByID(ctx, userID); err == nil && u != nil {
			onlyEmail = u.Email
		}
	}
	page, err := s.Tasks.Search(ctx, q, onlyUserID, onlyEmail)
	if err != nil {
		return nil, 0, err
	}
	items := make([]dto.TaskItemResponse, 0, len(page.Items))
	for _, t := range page.Items {
		items = append(items, taskToDTO(t))
	}
	return items, page.Total, nil
}

func taskToDTO(t domain.Task) dto.TaskItemResponse {
	return dto.TaskItemResponse{
		ID:              t.ID,
		Email:           t.Email,
		TaskName:        t.TaskName,
		DescriptionTask: t.DescriptionTask,
		LinkInput:       t.LinkInput,
		Deadline:        t.Deadline,
		Status:          t.Status,
		Step:            TaskWorkflowStep(t.Status),
		TotalSteps:      len(TaskWorkflowSteps),
		Jobs:            t.Jobs,
		Departement:     t.Departement,
		ProgressLink:    t.ProgressLink,
		ProgressNote:    t.ProgressNote,
	}
}

func (s *AppServices) ResolveTaskTargetUserID(ctx context.Context, task *domain.Task) string {
	if task == nil {
		return ""
	}
	if task.UserID != nil && *task.UserID != "" {
		return *task.UserID
	}
	if s.Users != nil && strings.TrimSpace(task.Email) != "" {
		if u, err := s.Users.FindByEmail(ctx, task.Email); err == nil && u != nil {
			return u.ID
		}
	}
	return ""
}

func (s *AppServices) AddTask(ctx context.Context, task domain.Task, actor ActivityActor) error {
	if strings.TrimSpace(task.TaskName) == "" || strings.TrimSpace(task.Email) == "" {
		return apperror.BadRequestKey("task.required_fields")
	}
	if task.ID == "" {
		task.ID = core.NewObjectIDHex()
	}
	target, err := s.Users.FindByEmail(ctx, task.Email)
	if err != nil {
		return err
	}
	targetUID := ""
	if target != nil {
		uid := target.ID
		targetUID = uid
		task.UserID = &uid
	}
	if err := s.Tasks.Insert(ctx, task); err != nil {
		return err
	}
	s.RecordActivity(ctx, domain.ActivityEntityTasks, task.ID, "created", "", task.Status, actor, task.TaskName)
	s.Realtime.PublishEntityChange(domain.ActivityEntityTasks, task.ID, "created", targetUID)
	if targetUID != "" && targetUID != actor.ID {
		s.EnqueueUserNotification(targetUID, "Tugas Baru: "+task.TaskName, "Deadline "+task.Deadline+" · oleh "+actor.Name)
	}
	return nil
}

func (s *AppServices) EditTask(ctx context.Context, id string, fields map[string]any) error {
	return s.Tasks.UpdateFields(ctx, id, fields)
}

func (s *AppServices) AdvanceTaskWorkflow(ctx context.Context, id string, actor ActivityActor) (string, int, error) {
	task, err := s.Tasks.FindByID(ctx, id)
	if err != nil {
		return "", 0, err
	}
	if task == nil {
		return "", 0, apperror.BadRequestKey("task.not_found")
	}
	nextStatus, nextStep, err := NextTaskStatus(task.Status)
	if err != nil {
		return "", 0, err
	}
	if err := s.Tasks.UpdateFields(ctx, id, map[string]any{"status": nextStatus}); err != nil {
		return "", 0, err
	}
	s.RecordActivity(ctx, domain.ActivityEntityTasks, id, "advanced", task.Status, nextStatus, actor, "")
	targetUID := s.ResolveTaskTargetUserID(ctx, task)
	s.Realtime.PublishEntityChange(domain.ActivityEntityTasks, id, "advanced", targetUID)
	if targetUID != "" && targetUID != actor.ID {
		s.EnqueueUserNotification(targetUID, "Status Tugas Naik: "+task.TaskName, task.Status+" → "+nextStatus+" · oleh "+actor.Name)
	}
	return nextStatus, nextStep, nil
}
