package service

import (
	"bytes"
	"context"
	"fmt"
	"strconv"
	"strings"

	"github.com/gofiber/fiber/v2"
	"github.com/xuri/excelize/v2"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/dto"
)

const (
	ExportMaxRows  uint32 = 10_000
	BulkDeleteMax         = 500
	exportIDsMax          = 1_000
)

type ExportTable struct {
	Headers []string
	Rows    [][]string
}

func ParseExportIDs(raw string) ([]string, error) {
	if strings.TrimSpace(raw) == "" {
		return nil, nil
	}
	seen := make(map[string]bool)
	var out []string
	for _, part := range strings.Split(raw, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		id, err := core.ParseObjectID(part, "ID")
		if err != nil {
			return nil, apperror.BadRequest(fmt.Sprintf("ID tidak valid: %s", part))
		}
		if !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	if len(out) > exportIDsMax {
		return nil, apperror.BadRequest(fmt.Sprintf("Maksimal %d id per export", exportIDsMax))
	}
	return out, nil
}

func ParseBulkIDs(rawIDs []string) ([]string, error) {
	seen := make(map[string]bool)
	out := make([]string, 0, len(rawIDs))
	for _, raw := range rawIDs {
		id, err := core.ParseObjectID(raw, "ID")
		if err != nil {
			return nil, apperror.BadRequest(fmt.Sprintf("ID tidak valid: %s", raw))
		}
		if !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	if len(out) > BulkDeleteMax {
		return nil, apperror.BadRequest(fmt.Sprintf("Maksimal %d id per penghapusan massal", BulkDeleteMax))
	}
	return out, nil
}

func valueCell(v any) string {
	if v == nil {
		return ""
	}
	switch val := v.(type) {
	case string:
		return val
	case int:
		return strconv.Itoa(val)
	case int32:
		return strconv.FormatInt(int64(val), 10)
	case int64:
		return strconv.FormatInt(val, 10)
	case float64:
		return strconv.FormatFloat(val, 'f', -1, 64)
	case bool:
		return strconv.FormatBool(val)
	default:
		return fmt.Sprintf("%v", val)
	}
}

func RenderCSV(table ExportTable) []byte {
	var buf bytes.Buffer
	buf.Write([]byte{0xEF, 0xBB, 0xBF})
	writeRow := func(row []string) {
		for i, cell := range row {
			if i > 0 {
				buf.WriteByte(',')
			}
			buf.WriteString(CSVCell(cell))
		}
		buf.WriteByte('\n')
	}
	writeRow(table.Headers)
	for _, r := range table.Rows {
		writeRow(r)
	}
	return buf.Bytes()
}

func RenderXLSX(table ExportTable) ([]byte, error) {
	f := excelize.NewFile()
	defer f.Close()
	sheet := f.GetSheetName(0)

	headerStyle, err := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Bold: true},
		Fill: excelize.Fill{Type: "pattern", Color: []string{"#FCE7F3"}, Pattern: 1},
	})
	if err != nil {
		return nil, apperror.Internal(err)
	}

	for col, h := range table.Headers {
		cell, _ := excelize.CoordinatesToCellName(col+1, 1)
		_ = f.SetCellStr(sheet, cell, h)
		_ = f.SetCellStyle(sheet, cell, cell, headerStyle)
	}
	for rowIdx, row := range table.Rows {
		for col, val := range row {
			cell, _ := excelize.CoordinatesToCellName(col+1, rowIdx+2)
			_ = f.SetCellStr(sheet, cell, val)
		}
	}
	_ = f.SetPanes(sheet, &excelize.Panes{
		Freeze:      true,
		Split:       false,
		XSplit:      0,
		YSplit:      1,
		TopLeftCell: "A2",
		ActivePane:  "bottomLeft",
	})
	if len(table.Rows) > 0 && len(table.Headers) > 0 {
		endCell, _ := excelize.CoordinatesToCellName(len(table.Headers), len(table.Rows)+1)
		_ = f.AutoFilter(sheet, "A1:"+endCell, nil)
	}
	buf, err := f.WriteToBuffer()
	if err != nil {
		return nil, apperror.Internal(err)
	}
	return buf.Bytes(), nil
}

func SendExport(c *fiber.Ctx, table ExportTable, format, filenameBase string) error {
	var data []byte
	var contentType, ext string
	switch strings.ToLower(strings.TrimSpace(format)) {
	case "", "csv":
		data = RenderCSV(table)
		contentType = "text/csv; charset=utf-8"
		ext = "csv"
	case "xlsx":
		var err error
		data, err = RenderXLSX(table)
		if err != nil {
			return err
		}
		contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
		ext = "xlsx"
	default:
		return apperror.BadRequest("Format export harus csv atau xlsx")
	}

	filename := fmt.Sprintf("%s_%s.%s", filenameBase, core.NowJakarta().Format("20060102"), ext)
	c.Set(fiber.HeaderContentType, contentType)
	c.Set(fiber.HeaderContentDisposition, fmt.Sprintf(`attachment; filename="%s"`, filename))
	return c.Send(data)
}

func exportQuery(q domain.PageQuery) domain.PageQuery {
	q.Page = 1
	q.PerPage = ExportMaxRows
	return q
}

func (s *AppServices) ExportUserTable(ctx context.Context, callerRole int32, includeAdmins bool, q domain.PageQuery, ids []string) (ExportTable, error) {
	var users []domain.User
	var err error
	if ids != nil {
		found, err := s.Users.FindByIDs(ctx, ids)
		if err != nil {
			return ExportTable{}, err
		}
		for _, u := range found {
			if (includeAdmins && callerRole == 1) || u.Jobs == "Magang" || u.Jobs == "Karyawan" {
				users = append(users, u)
			}
		}
	} else {
		eq := exportQuery(q)
		var page domain.Page[domain.User]
		if includeAdmins && callerRole == 1 {
			page, err = s.Users.SearchAll(ctx, eq)
		} else {
			page, err = s.Users.SearchStaff(ctx, eq)
		}
		if err != nil {
			return ExportTable{}, err
		}
		users = page.Items
	}

	rows := make([][]string, 0, len(users))
	for i, u := range users {
		nik := u.NIK
		if callerRole == 2 {
			nik = MaskTail(u.NIK)
		}
		rows = append(rows, []string{
			strconv.Itoa(i + 1), u.Nama, u.Email, u.Jobs, u.Departement, nik,
			strconv.FormatInt(u.Absen.Hadir, 10),
			strconv.FormatInt(u.Absen.Telat, 10),
			strconv.FormatInt(u.Absen.TidakHadir, 10),
			strconv.FormatInt(u.Absen.Libur, 10),
		})
	}
	return ExportTable{
		Headers: []string{"No", "Nama", "Email", "Jobs", "Departement", "NIK", "Hadir", "Telat", "Tidak Hadir", "Libur"},
		Rows:    rows,
	}, nil
}

func (s *AppServices) ExportAttendanceTable(ctx context.Context, role int32, callerID string, q domain.PageQuery, ids []string) (ExportTable, error) {
	var items []dto.AttendanceItemResponse
	if ids != nil {
		docs, err := s.Attendance.FindByIDs(ctx, ids)
		if err != nil {
			return ExportTable{}, err
		}
		for _, doc := range docs {
			if role == 3 && doc.UserID != callerID {
				continue
			}
			nama, jobs, dept := "-", "-", "-"
			if owner, err := s.Users.FindByID(ctx, doc.UserID); err == nil && owner != nil {
				nama, jobs, dept = owner.Nama, owner.Jobs, owner.Departement
			}
			items = append(items, s.attendanceRowToDTO(ctx, doc, nama, jobs, dept))
		}
	} else {
		var err error
		items, _, err = s.ListAttendance(ctx, role, callerID, exportQuery(q))
		if err != nil {
			return ExportTable{}, err
		}
	}

	rows := make([][]string, 0, len(items))
	for i, item := range items {
		verified := "Tidak"
		if item.FaceVerified {
			verified = "Ya"
		}
		rows = append(rows, []string{
			strconv.Itoa(i + 1),
			item.TanggalHadir,
			item.Nama,
			item.Jobs,
			item.Departement,
			item.WaktuHadir,
			item.WaktuKeluar,
			valueCell(item.StatusHadir),
			item.LocationStatus,
			valueCell(item.DistanceM),
			verified,
			valueCell(item.FaceScore),
		})
	}
	return ExportTable{
		Headers: []string{"No", "Tanggal", "Nama", "Jobs", "Departemen", "Masuk", "Keluar", "Status", "Status Lokasi", "Jarak (m)", "Wajah Terverifikasi", "Skor Wajah"},
		Rows:    rows,
	}, nil
}

func (s *AppServices) ExportTaskTable(ctx context.Context, role int32, callerID string, q domain.PageQuery, ids []string) (ExportTable, error) {
	var items []dto.TaskItemResponse
	if ids != nil {
		docs, err := s.Tasks.FindByIDs(ctx, ids)
		if err != nil {
			return ExportTable{}, err
		}
		email := ""
		if role == 3 {
			if u, err := s.Users.FindByID(ctx, callerID); err == nil && u != nil {
				email = u.Email
			}
		}
		for _, t := range docs {
			if role == 3 && (t.UserID == nil || *t.UserID != callerID) && t.Email != email {
				continue
			}
			items = append(items, taskToDTO(t))
		}
	} else {
		var err error
		items, _, err = s.ListTasks(ctx, role, callerID, exportQuery(q))
		if err != nil {
			return ExportTable{}, err
		}
	}

	rows := make([][]string, 0, len(items))
	for i, item := range items {
		rows = append(rows, []string{
			strconv.Itoa(i + 1),
			item.TaskName,
			item.Email,
			item.DescriptionTask,
			item.Deadline,
			item.Status,
			item.Jobs,
			item.Departement,
			item.LinkInput,
			item.ProgressLink,
			item.ProgressNote,
		})
	}
	return ExportTable{
		Headers: []string{"No", "Tugas", "Penerima", "Deskripsi", "Deadline", "Status", "Jobs", "Departemen", "Link Input", "Progress", "Catatan Progress"},
		Rows:    rows,
	}, nil
}

func (s *AppServices) ExportSupportTable(ctx context.Context, q domain.PageQuery, ids []string) (ExportTable, error) {
	var faqs []domain.Faq
	var err error
	if ids != nil {
		faqs, err = s.Support.FindByIDs(ctx, ids)
	} else {
		var page domain.Page[domain.Faq]
		page, err = s.Support.Search(ctx, exportQuery(q))
		faqs = page.Items
	}
	if err != nil {
		return ExportTable{}, err
	}
	rows := make([][]string, 0, len(faqs))
	for i, f := range faqs {
		rows = append(rows, []string{
			strconv.Itoa(i + 1), f.NoTicket, f.Name, f.Email, f.Message, f.Status, f.CreatedAt,
		})
	}
	return ExportTable{
		Headers: []string{"No", "No Tiket", "Nama", "Email", "Pesan", "Status", "Dibuat"},
		Rows:    rows,
	}, nil
}

