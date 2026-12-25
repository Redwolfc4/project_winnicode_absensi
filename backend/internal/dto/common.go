package dto

type MessageResponse struct {
	Result string `json:"result"`
	Msg    string `json:"msg,omitempty"`
}

type RedirectMessageResponse struct {
	Result   string `json:"result"`
	Msg      string `json:"msg"`
	Redirect string `json:"redirect,omitempty"`
}

type BulkDeleteRequest struct {
	IDs []string `json:"ids"`
}

type BulkDeleteResponse struct {
	Result    string `json:"result"`
	Msg       string `json:"msg"`
	Deleted   int64  `json:"deleted"`
	Requested int    `json:"requested"`
}

type ServiceHealth struct {
	Healthy bool   `json:"healthy"`
	Status  string `json:"status"`
	Msg     string `json:"msg"`
	Error   string `json:"error,omitempty"`
}

type HealthResponse struct {
	Result   string                   `json:"result"`
	Status   string                   `json:"status"`
	Database string                   `json:"database"`
	Env      string                   `json:"env"`
	TimeWIB  string                   `json:"time_wib"`
	Services map[string]ServiceHealth `json:"services,omitempty"`
}

type TimeResponse struct {
	Result   string `json:"result"`
	DateTime string `json:"dateTime"`
}

type CronResponse struct {
	Result       string `json:"result"`
	MarkedAbsent int    `json:"marked_absent"`
}

type UploadResponse struct {
	Result string `json:"result"`
	Msg    string `json:"msg"`
	URL    string `json:"url"`
}
