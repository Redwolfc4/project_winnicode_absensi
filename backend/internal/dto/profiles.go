package dto

type EnrollFaceRequest struct {
	Descriptor []float64 `json:"descriptor"`
	Consent    bool      `json:"consent"`
}

type UpdateProfileResponse struct {
	Result string  `json:"result"`
	Msg    string  `json:"msg"`
	URL    *string `json:"url"`
}

type EnrollFaceResponse struct {
	Result       string `json:"result"`
	Msg          string `json:"msg"`
	FaceEnrolled bool   `json:"face_enrolled"`
}

