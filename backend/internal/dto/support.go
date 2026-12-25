package dto

import "absensiku/internal/domain"

type AskRequest struct {
	Name    string `json:"name"`
	Email   string `json:"email"`
	Message string `json:"message"`
}

type AskResponse struct {
	Result   string `json:"result"`
	NoTicket string `json:"no_ticket"`
	Msg      string `json:"msg"`
}

type UpdateSupportStatusRequest struct {
	ID     string `json:"id"`
	Status string `json:"status"`
}

type SupportListResponse struct {
	Result  string       `json:"result"`
	Items   []domain.Faq `json:"items"`
	Total   int64        `json:"total"`
	Page    uint32       `json:"page"`
	PerPage uint32       `json:"per_page"`
}

