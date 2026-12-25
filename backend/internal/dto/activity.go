package dto

import "time"

type ActivityLogItemResponse struct {
	ID         string    `json:"id"`
	EntityType string    `json:"entity_type"`
	EntityID   string    `json:"entity_id"`
	Action     string    `json:"action"`
	FromStatus string    `json:"from_status"`
	ToStatus   string    `json:"to_status"`
	ActorID    string    `json:"actor_id"`
	ActorName  string    `json:"actor_name"`
	ActorEmail string    `json:"actor_email"`
	ActorRole  string    `json:"actor_role"`
	Note       string    `json:"note"`
	CreatedAt  time.Time `json:"created_at"`
}

type ActivityListResponse struct {
	Result string                    `json:"result"`
	Items  []ActivityLogItemResponse `json:"items"`
}

