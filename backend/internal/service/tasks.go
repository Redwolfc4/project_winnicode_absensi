package service

import (
	"context"
	"strings"

	"absensiku/internal/apperror"
	"absensiku/internal/domain"
	"absensiku/internal/dto"
)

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
		Jobs:            t.Jobs,
		Departement:     t.Departement,
		ProgressLink:    t.ProgressLink,
		ProgressNote:    t.ProgressNote,
	}
}

func (s *AppServices) AddTask(ctx context.Context, task domain.Task) error {
	if strings.TrimSpace(task.TaskName) == "" || strings.TrimSpace(task.Email) == "" {
		return apperror.BadRequest("Nama tugas dan email penerima wajib diisi")
	}
	target, err := s.Users.FindByEmail(ctx, task.Email)
	if err != nil {
		return err
	}
	if target != nil {
		uid := target.ID
		task.UserID = &uid
	}
	return s.Tasks.Insert(ctx, task)
}

func (s *AppServices) EditTask(ctx context.Context, id string, fields map[string]any) error {
	return s.Tasks.UpdateFields(ctx, id, fields)
}
