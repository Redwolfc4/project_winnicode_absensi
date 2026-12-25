package handlers

import (
	"net/http"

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

type SupportHandler struct {
	State *httptransport.AppState
}

func (h SupportHandler) Ask(c *fiber.Ctx) error {
	var body dto.AskRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequestKey("common.invalid_payload")
	}
	ip := middleware.ClientIP(c, h.State.Config.TrustProxy)
	ctx := c.UserContext()
	if err := h.State.Services.Limiter.Hit(ctx, "ask-ip:"+ip, service.AskPerIP); err != nil {
		return err
	}
	ticket, err := h.State.Services.AskSupport(ctx, body.Name, body.Email, body.Message)
	if err != nil {
		return err
	}
	return c.Status(http.StatusCreated).JSON(dto.AskResponse{
		Result:   "success",
		NoTicket: ticket,
		Msg:      i18n.T(ctx, "support.sent"),
	})
}

func (h SupportHandler) ListSupportTickets(c *fiber.Ctx) error {
	if err := middleware.RequireAdmin(middleware.GetClaims(c)); err != nil {
		return err
	}
	q := domain.ParsePageQuery(c.Queries(), []string{"status"})
	page, err := h.State.Services.Support.Search(c.UserContext(), q)
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.SupportListResponse{
		Result:  "success",
		Items:   page.Items,
		Total:   page.Total,
		Page:    q.Page,
		PerPage: q.PerPage,
	})
}

func (h SupportHandler) ExportSupportTickets(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequireAdmin(claims); err != nil {
		return err
	}
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "export.csv"); err != nil {
		return err
	}
	params := c.Queries()
	ids, err := service.ParseExportIDs(params["ids"])
	if err != nil {
		return err
	}
	q := domain.ParsePageQuery(params, []string{"status"})
	table, err := h.State.Services.ExportSupportTable(c.UserContext(), q, ids)
	if err != nil {
		return err
	}
	return service.SendExport(c, table, params["format"], "riwayat_bantuan")
}

func (h SupportHandler) UpdateSupportStatus(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequireAdmin(claims); err != nil {
		return err
	}
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "bantuan.manage"); err != nil {
		return err
	}
	var body dto.UpdateSupportStatusRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequestKey("common.invalid_payload")
	}
	oid, err := core.ParseObjectID(body.ID, "label.support_id")
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	actor := h.State.Services.ResolveActor(ctx, claims.UserID, claims.Jobs)
	msg, err := h.State.Services.UpdateSupportStatus(ctx, oid, body.Status, actor)
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    msg,
	})
}
