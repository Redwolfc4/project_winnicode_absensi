package dto

type AddTaskRequest struct {
	TaskName        string `json:"taskName"`
	DescriptionTask string `json:"description_task"`
	LinkInput       string `json:"link_input"`
	Deadline        string `json:"deadline"`
	SendToUser      string `json:"send_to_user"`
	Jobs            string `json:"jobs"`
	Departement     string `json:"departement"`
}

type EditTaskRequest struct {
	ID              string  `json:"id"`
	Status          *string `json:"status"`
	TaskName        *string `json:"task_name"`
	DescriptionTask *string `json:"description_task"`
	Deadline        *string `json:"deadline"`
}

type DeleteTaskRequest struct {
	ID string `json:"id"`
}

type AdvanceTaskRequest struct {
	ID string `json:"id"`
}

type UserSubmitTaskRequest struct {
	ID           string `json:"id"`
	ProgressLink string `json:"progress_link"`
	ProgressNote string `json:"progress_note"`
}

type TaskItemResponse struct {
	ID              string `json:"id"`
	Email           string `json:"email"`
	TaskName        string `json:"task_name"`
	DescriptionTask string `json:"description_task"`
	LinkInput       string `json:"link_input"`
	Deadline        string `json:"deadline"`
	Status          string `json:"status"`
	Step            int    `json:"step"`
	TotalSteps      int    `json:"total_steps"`
	Jobs            string `json:"jobs"`
	Departement     string `json:"departement"`
	ProgressLink    string `json:"progress_link"`
	ProgressNote    string `json:"progress_note"`
}

type TaskWorkflowResponse struct {
	Result     string `json:"result"`
	Msg        string `json:"msg"`
	Status     string `json:"status"`
	Step       int    `json:"step"`
	TotalSteps int    `json:"total_steps"`
}

type TaskListResponse struct {
	Result  string             `json:"result"`
	Items   []TaskItemResponse `json:"items"`
	Total   int64              `json:"total"`
	Page    uint32             `json:"page"`
	PerPage uint32             `json:"per_page"`
}
