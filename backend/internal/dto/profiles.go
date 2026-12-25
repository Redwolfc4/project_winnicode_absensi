package dto

import "time"

type EnrollFaceRequest struct {
	UserID     string    `json:"user_id,omitempty"`
	Descriptor []float64 `json:"descriptor"`
	Consent    bool      `json:"consent"`
	Label      string    `json:"label"`
}

type FaceTemplateView struct {
	ID        string    `json:"id"`
	Label     string    `json:"label"`
	PhotoURL  string    `json:"photo_url"`
	CreatedAt time.Time `json:"created_at"`
}

type FaceListResponse struct {
	Result   string             `json:"result"`
	Items    []FaceTemplateView `json:"items"`
	MaxFaces int                `json:"max_faces"`
}

type UpdateProfileResponse struct {
	Result string  `json:"result"`
	Msg    string  `json:"msg"`
	URL    *string `json:"url"`
}

type EnrollFaceResponse struct {
	Result       string            `json:"result"`
	Msg          string            `json:"msg"`
	FaceEnrolled bool              `json:"face_enrolled"`
	Face         *FaceTemplateView `json:"face,omitempty"`
}
