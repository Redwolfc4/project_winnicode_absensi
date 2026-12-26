package repository

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
)

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

func decodeJSONB(raw []byte) any {
	if len(raw) == 0 {
		return nil
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	var v any
	if err := dec.Decode(&v); err != nil {
		return nil
	}
	if num, ok := v.(json.Number); ok {
		if i, err := num.Int64(); err == nil {
			return i
		}
		if f, err := num.Float64(); err == nil {
			return f
		}
	}
	return v
}

func encodeJSONB(v any) ([]byte, error) {
	if v == nil {
		return []byte("null"), nil
	}
	return json.Marshal(v)
}

var userAllowedCols = map[string]bool{
	"nama": true, "email": true, "password": true, "departement": true, "jobs": true,
	"role": true, "photo_profile": true, "nip": true, "nik": true, "no_hp": true, "alamat": true,
	"asal_sekolah": true, "mulai_kerja": true, "akhir_kerja": true, "waktu_awal_kerja": true,
	"waktu_akhir_kerja": true, "role_id": true, "department_id": true,
	"face_embedding": true, "face_enrolled_at": true,
}

var taskAllowedCols = map[string]bool{
	"user_id": true, "email": true, "task_name": true, "description_task": true,
	"link_input": true, "deadline": true, "status": true, "jobs": true,
	"departement": true, "progress_link": true, "progress_note": true,
}

var absenExtraCols = map[string]bool{
	"status_hadir": true, "waktu_hadir": true, "tanggal_hadir": true, "photo_key": true,
	"face_score": true, "face_verified": true, "latitude": true, "longitude": true,
	"accuracy_m": true, "distance_m": true, "location_status": true, "location_name": true, "catatan_keluar": true,
}

func buildUpdateAssignments(b *sqlBuilder, allowed map[string]bool, fields map[string]any, needsComma bool) (int, error) {
	keys := make([]string, 0, len(fields))
	for k := range fields {
		keys = append(keys, k)
	}
	sort.Strings(keys)

	added := 0
	for _, k := range keys {
		if !allowed[k] {
			return 0, apperror.InternalMsg(fmt.Sprintf("kolom tidak dikenal: %s", k))
		}
		if needsComma {
			b.Write(", ")
		}
		val := fields[k]
		if k == "status_hadir" {
			raw, err := encodeJSONB(val)
			if err != nil {
				return 0, apperror.Internal(err)
			}
			val = raw
		}
		ph := b.Bind(val)
		b.Write(k)
		b.Write(" = ")
		b.Write(ph)
		needsComma = true
		added++
	}
	return added, nil
}

// ---------- Users ----------

const userColsSQL = `id, nama, email, password, departement, jobs, role, photo_profile, nip, nik, no_hp, alamat, asal_sekolah, mulai_kerja, akhir_kerja, waktu_awal_kerja, waktu_akhir_kerja, absen_hadir, absen_telat, absen_tidak_hadir, absen_libur, role_id, department_id, face_embedding, face_enrolled_at`

func scanUser(r pgx.Row) (domain.User, error) {
	var u domain.User
	err := r.Scan(
		&u.ID, &u.Nama, &u.Email, &u.Password, &u.Departement, &u.Jobs, &u.Role,
		&u.PhotoProfile, &u.NIP, &u.NIK, &u.NoHP, &u.Alamat, &u.AsalSekolah,
		&u.MulaiKerja, &u.AkhirKerja, &u.WaktuAwalKerja, &u.WaktuAkhirKerja,
		&u.Absen.Hadir, &u.Absen.Telat, &u.Absen.TidakHadir, &u.Absen.Libur,
		&u.RoleID, &u.DepartmentID, &u.FaceEmbedding, &u.FaceEnrolledAt,
	)
	if u.FaceEmbedding == nil {
		u.FaceEmbedding = []float64{}
	}
	return u, err
}

func scanUsers(rows pgx.Rows) ([]domain.User, error) {
	out := make([]domain.User, 0)
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			return nil, apperror.Internal(err)
		}
		out = append(out, u)
	}
	return out, rows.Err()
}

func counterSQL(field string) (string, error) {
	switch field {
	case "absen.hadir", "hadir":
		return "UPDATE users SET absen_hadir = absen_hadir + 1 WHERE id = $1", nil
	case "absen.telat", "telat":
		return "UPDATE users SET absen_telat = absen_telat + 1 WHERE id = $1", nil
	case "absen.tidak_hadir", "tidak_hadir":
		return "UPDATE users SET absen_tidak_hadir = absen_tidak_hadir + 1 WHERE id = $1", nil
	case "absen.libur", "libur":
		return "UPDATE users SET absen_libur = absen_libur + 1 WHERE id = $1", nil
	default:
		return "", apperror.InternalMsg(fmt.Sprintf("counter absen tidak dikenal: %s", field))
	}
}

var (
	userSort = map[string]string{
		"name":       "nama",
		"email":      "email",
		"jobs":       "jobs",
		"department": "departement",
		"present":    "absen_hadir",
		"late":       "absen_telat",
		"absent":     "absen_tidak_hadir",
	}
	userFilters = map[string]string{
		"jobs":       "jobs",
		"department": "departement",
	}
	userSearch = []string{"nama", "email", "nip", "departement", "jobs"}

	staffListSpec = ListSpec{
		From:       "FROM users",
		Base:       "jobs IN ('Magang', 'Karyawan')",
		Columns:    userColsSQL,
		Search:     userSearch,
		Sort:       userSort,
		Filters:    userFilters,
		TieBreaker: "id DESC",
	}

	allUsersListSpec = ListSpec{
		From:       "FROM users",
		Base:       "TRUE",
		Columns:    userColsSQL,
		Search:     userSearch,
		Sort:       userSort,
		Filters:    userFilters,
		TieBreaker: "id DESC",
	}
)

type UserRepo struct {
	pool *pgxpool.Pool
}

func NewUserRepo(pool *pgxpool.Pool) *UserRepo {
	return &UserRepo{pool: pool}
}

func (r *UserRepo) FindByID(ctx context.Context, id string) (*domain.User, error) {
	u, err := scanUser(r.pool.QueryRow(ctx, `SELECT `+userColsSQL+` FROM users WHERE id = $1`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, apperror.Internal(err)
	}
	return &u, nil
}

func (r *UserRepo) FindByEmail(ctx context.Context, email string) (*domain.User, error) {
	u, err := scanUser(r.pool.QueryRow(ctx, `SELECT `+userColsSQL+` FROM users WHERE email = $1`, email))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, apperror.Internal(err)
	}
	return &u, nil
}

func (r *UserRepo) FindByEmailAndJobs(ctx context.Context, email, jobs string) (*domain.User, error) {
	u, err := scanUser(r.pool.QueryRow(ctx, `SELECT `+userColsSQL+` FROM users WHERE email = $1 AND jobs = $2`, email, jobs))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, apperror.Internal(err)
	}
	return &u, nil
}

func (r *UserRepo) FindDefaultAdmin(ctx context.Context) (*domain.User, error) {
	u, err := scanUser(r.pool.QueryRow(ctx, `SELECT `+userColsSQL+` FROM users WHERE jobs = 'Admin' AND departement = 'Superuser' AND role = 1 LIMIT 1`))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, apperror.Internal(err)
	}
	return &u, nil
}

func (r *UserRepo) ListKaryawanMagang(ctx context.Context) ([]domain.User, error) {
	rows, err := r.pool.Query(ctx, `SELECT `+userColsSQL+` FROM users WHERE jobs IN ('Magang', 'Karyawan') ORDER BY id DESC`)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	return scanUsers(rows)
}

func (r *UserRepo) ListDepartments(ctx context.Context) ([]string, error) {
	rows, err := r.pool.Query(ctx, `SELECT DISTINCT departement FROM users WHERE departement <> '' ORDER BY 1`)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	out := make([]string, 0)
	for rows.Next() {
		var d string
		if err := rows.Scan(&d); err != nil {
			return nil, apperror.Internal(err)
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *UserRepo) SearchStaff(ctx context.Context, q domain.PageQuery) (domain.Page[domain.User], error) {
	return FetchPage(ctx, r.pool, staffListSpec, q, nil, scanUser)
}

func (r *UserRepo) SearchAll(ctx context.Context, q domain.PageQuery) (domain.Page[domain.User], error) {
	return FetchPage(ctx, r.pool, allUsersListSpec, q, nil, scanUser)
}

func (r *UserRepo) ListByRole(ctx context.Context, role int32) ([]domain.User, error) {
	rows, err := r.pool.Query(ctx, `SELECT `+userColsSQL+` FROM users WHERE role = $1 ORDER BY id`, role)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	return scanUsers(rows)
}

func (r *UserRepo) ListAll(ctx context.Context) ([]domain.User, error) {
	rows, err := r.pool.Query(ctx, `SELECT `+userColsSQL+` FROM users ORDER BY id`)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	return scanUsers(rows)
}

func (r *UserRepo) Insert(ctx context.Context, u domain.User) (string, error) {
	id := u.ID
	if id == "" {
		id = core.NewObjectIDHex()
	}
	nip := strings.TrimSpace(u.NIP)
	if nip == "" {
		nip = core.GenerateNIP(core.NowJakarta())
	}
	emb := u.FaceEmbedding
	if emb == nil {
		emb = []float64{}
	}
	_, err := r.pool.Exec(ctx,
		`INSERT INTO users (`+userColsSQL+`) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)`,
		id, u.Nama, u.Email, u.Password, u.Departement, u.Jobs, u.Role,
		u.PhotoProfile, nip, u.NIK, u.NoHP, u.Alamat, u.AsalSekolah,
		u.MulaiKerja, u.AkhirKerja, u.WaktuAwalKerja, u.WaktuAkhirKerja,
		u.Absen.Hadir, u.Absen.Telat, u.Absen.TidakHadir, u.Absen.Libur,
		u.RoleID, u.DepartmentID, emb, u.FaceEnrolledAt,
	)
	if err != nil {
		if isUniqueViolation(err) {
			return "", apperror.BadRequestKey("validation.email_exists")
		}
		return "", apperror.Internal(err)
	}
	return id, nil
}

func (r *UserRepo) UpdateFields(ctx context.Context, id string, fields map[string]any) error {
	b := newSQLBuilder("UPDATE users SET ")
	added, err := buildUpdateAssignments(b, userAllowedCols, fields, false)
	if err != nil {
		return err
	}
	if added == 0 {
		return nil
	}
	ph := b.Bind(id)
	b.Write(" WHERE id = ")
	b.Write(ph)
	if _, err := r.pool.Exec(ctx, b.sb.String(), b.args...); err != nil {
		if isUniqueViolation(err) {
			return apperror.BadRequestKey("validation.email_exists")
		}
		return apperror.Internal(err)
	}
	return nil
}

func (r *UserRepo) UpdatePasswordByEmail(ctx context.Context, email, passwordHash string) error {
	if _, err := r.pool.Exec(ctx, `UPDATE users SET password = $1 WHERE email = $2`, passwordHash, email); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

func (r *UserRepo) DeleteByID(ctx context.Context, id string) error {
	if _, err := r.pool.Exec(ctx, `DELETE FROM users WHERE id = $1`, id); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

func (r *UserRepo) FindByIDs(ctx context.Context, ids []string) ([]domain.User, error) {
	if len(ids) == 0 {
		return []domain.User{}, nil
	}
	rows, err := r.pool.Query(ctx, `SELECT `+userColsSQL+` FROM users WHERE id = ANY($1)`, ids)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	return scanUsers(rows)
}

func (r *UserRepo) DeleteByIDs(ctx context.Context, ids []string) (int64, error) {
	if len(ids) == 0 {
		return 0, nil
	}
	tag, err := r.pool.Exec(ctx, `DELETE FROM users WHERE id = ANY($1)`, ids)
	if err != nil {
		return 0, apperror.Internal(err)
	}
	return tag.RowsAffected(), nil
}

// ---------- Attendance ----------

const absenColsSQL = `id, user_id, status_hadir, waktu_hadir, waktu_keluar, ket_keluar, tanggal_hadir, photo_key, face_score, face_verified, latitude, longitude, accuracy_m, distance_m, location_status, location_name, tanggal_iso, catatan_keluar`

var attendanceListSpec = ListSpec{
	From: "FROM absen_magang a LEFT JOIN users u ON u.id = a.user_id",
	Base: "TRUE",
	Columns: `a.id, a.user_id, a.status_hadir, a.waktu_hadir, a.waktu_keluar, a.ket_keluar,
		a.tanggal_hadir, a.photo_key, a.face_score, a.face_verified, a.latitude, a.longitude,
		a.accuracy_m, a.distance_m, a.location_status, a.location_name, a.tanggal_iso, a.catatan_keluar,
		COALESCE(u.nama, '-') AS owner_nama, COALESCE(u.jobs, '-') AS owner_jobs,
		COALESCE(u.departement, '-') AS owner_departement`,
	Search: []string{"u.nama", "u.email", "a.tanggal_hadir"},
	Sort: map[string]string{
		"date":      "COALESCE(a.tanggal_iso::text, a.id)",
		"name":      "u.nama",
		"check_in":  "a.waktu_hadir",
		"check_out": "a.waktu_keluar",
		"status":    "(a.status_hadir #>> '{}')",
	},
	Filters: map[string]string{
		"status":     "(a.status_hadir #>> '{}')",
		"jobs":       "u.jobs",
		"department": "u.departement",
	},
	DateColumn: "a.tanggal_iso",
	TieBreaker: "a.id DESC",
}

func scanAbsen(r pgx.Row) (domain.Absen, error) {
	var a domain.Absen
	var statusRaw, ketRaw []byte
	err := r.Scan(
		&a.ID, &a.UserID, &statusRaw, &a.WaktuHadir, &a.WaktuKeluar, &ketRaw,
		&a.TanggalHadir, &a.PhotoKey, &a.FaceScore, &a.FaceVerified,
		&a.Latitude, &a.Longitude, &a.AccuracyM, &a.DistanceM,
		&a.LocationStatus, &a.LocationName, &a.TanggalISO, &a.CatatanKeluar,
	)
	if err != nil {
		return a, err
	}
	a.StatusHadir = decodeJSONB(statusRaw)
	a.KetKeluar = decodeJSONB(ketRaw)
	return a, nil
}

func scanAttendanceRow(r pgx.Row) (domain.AttendanceRow, error) {
	var row domain.AttendanceRow
	var statusRaw, ketRaw []byte
	err := r.Scan(
		&row.Doc.ID, &row.Doc.UserID, &statusRaw, &row.Doc.WaktuHadir, &row.Doc.WaktuKeluar, &ketRaw,
		&row.Doc.TanggalHadir, &row.Doc.PhotoKey, &row.Doc.FaceScore, &row.Doc.FaceVerified,
		&row.Doc.Latitude, &row.Doc.Longitude, &row.Doc.AccuracyM, &row.Doc.DistanceM,
		&row.Doc.LocationStatus, &row.Doc.LocationName, &row.Doc.TanggalISO, &row.Doc.CatatanKeluar,
		&row.Nama, &row.Jobs, &row.Departement,
	)
	if err != nil {
		return row, err
	}
	row.Doc.StatusHadir = decodeJSONB(statusRaw)
	row.Doc.KetKeluar = decodeJSONB(ketRaw)
	return row, nil
}

type AttendanceRepo struct {
	pool *pgxpool.Pool
}

func NewAttendanceRepo(pool *pgxpool.Pool) *AttendanceRepo {
	return &AttendanceRepo{pool: pool}
}

func (r *AttendanceRepo) FindByID(ctx context.Context, id string) (*domain.Absen, error) {
	a, err := scanAbsen(r.pool.QueryRow(ctx,
		`SELECT `+absenColsSQL+` FROM absen_magang WHERE id = $1`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, apperror.Internal(err)
	}
	return &a, nil
}

func (r *AttendanceRepo) FindLatestByUser(ctx context.Context, userID string) (*domain.Absen, error) {
	a, err := scanAbsen(r.pool.QueryRow(ctx,
		`SELECT `+absenColsSQL+` FROM absen_magang WHERE user_id = $1 ORDER BY id DESC LIMIT 1`, userID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, apperror.Internal(err)
	}
	return &a, nil
}

func (r *AttendanceRepo) Search(ctx context.Context, q domain.PageQuery, onlyUser string) (domain.Page[domain.AttendanceRow], error) {
	return FetchPage(ctx, r.pool, attendanceListSpec, q, func(b *sqlBuilder) {
		if onlyUser != "" {
			ph := b.Bind(onlyUser)
			b.Write(" AND a.user_id = ")
			b.Write(ph)
		}
	}, scanAttendanceRow)
}

func (r *AttendanceRepo) InsertWithCounter(ctx context.Context, doc domain.Absen, counterField string) error {
	cSQL, err := counterSQL(counterField)
	if err != nil {
		return err
	}
	id := doc.ID
	if id == "" {
		id = core.NewObjectIDHex()
	}
	statusRaw, err := encodeJSONB(doc.StatusHadir)
	if err != nil {
		return apperror.Internal(err)
	}
	ketRaw, err := encodeJSONB(doc.KetKeluar)
	if err != nil {
		return apperror.Internal(err)
	}

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return apperror.Internal(err)
	}
	if _, err := tx.Exec(ctx,
		`INSERT INTO absen_magang (`+absenColsSQL+`) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
		id, doc.UserID, statusRaw, doc.WaktuHadir, doc.WaktuKeluar, ketRaw,
		doc.TanggalHadir, doc.PhotoKey, doc.FaceScore, doc.FaceVerified,
		doc.Latitude, doc.Longitude, doc.AccuracyM, doc.DistanceM,
		doc.LocationStatus, doc.LocationName, doc.TanggalISO, doc.CatatanKeluar,
	); err != nil {
		_ = tx.Rollback(ctx)
		if isUniqueViolation(err) {
			return apperror.BadRequestKey("attendance.already_today")
		}
		return apperror.Internal(err)
	}
	if _, err := tx.Exec(ctx, cSQL, doc.UserID); err != nil {
		_ = tx.Rollback(ctx)
		return apperror.Internal(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

func (r *AttendanceRepo) UpdateCheckout(ctx context.Context, id, userID, waktuKeluar string, ketKeluar any, extra map[string]any) error {
	ketRaw, err := encodeJSONB(ketKeluar)
	if err != nil {
		return apperror.Internal(err)
	}
	b := newSQLBuilder("UPDATE absen_magang SET waktu_keluar = ")
	b.Write(b.Bind(waktuKeluar))
	b.Write(", ket_keluar = ")
	b.Write(b.Bind(ketRaw))
	if _, err := buildUpdateAssignments(b, absenExtraCols, extra, true); err != nil {
		return err
	}
	b.Write(" WHERE id = ")
	b.Write(b.Bind(id))
	b.Write(" AND user_id = ")
	b.Write(b.Bind(userID))
	if _, err := r.pool.Exec(ctx, b.sb.String(), b.args...); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

func (r *AttendanceRepo) DailySummary(ctx context.Context, days int64) ([]domain.DayStat, error) {
	if days < 1 {
		days = 1
	} else if days > 60 {
		days = 60
	}
	rows, err := r.pool.Query(ctx, `
		SELECT tanggal_hadir,
			COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '1') AS hadir,
			COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '2') AS telat,
			COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '3') AS tidak_hadir,
			COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '4') AS libur
		FROM absen_magang GROUP BY tanggal_hadir ORDER BY MAX(id) DESC LIMIT $1
	`, days)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	out := make([]domain.DayStat, 0)
	for rows.Next() {
		var d domain.DayStat
		if err := rows.Scan(&d.Date, &d.Hadir, &d.Telat, &d.TidakHadir, &d.Libur); err != nil {
			return nil, apperror.Internal(err)
		}
		out = append(out, d)
	}
	if err := rows.Err(); err != nil {
		return nil, apperror.Internal(err)
	}
	for i, j := 0, len(out)-1; i < j; i, j = i+1, j-1 {
		out[i], out[j] = out[j], out[i]
	}
	return out, nil
}

func (r *AttendanceRepo) DailySummaryRange(ctx context.Context, dates []string, onlyUsers []string) ([]domain.DayStat, error) {
	if len(dates) == 0 {
		return []domain.DayStat{}, nil
	}
	b := newSQLBuilder(`
		SELECT tanggal_hadir,
			COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '1') AS hadir,
			COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '2') AS telat,
			COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '3') AS tidak_hadir,
			COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '4') AS libur
		FROM absen_magang WHERE tanggal_hadir = ANY(`)
	b.Write(b.Bind(dates))
	b.Write(")")
	if onlyUsers != nil {
		if len(onlyUsers) == 0 {
			return []domain.DayStat{}, nil
		}
		b.Write(" AND user_id = ANY(")
		b.Write(b.Bind(onlyUsers))
		b.Write(")")
	}
	b.Write(" GROUP BY tanggal_hadir ORDER BY MAX(id)")
	rows, err := r.pool.Query(ctx, b.sb.String(), b.args...)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	out := make([]domain.DayStat, 0)
	for rows.Next() {
		var d domain.DayStat
		if err := rows.Scan(&d.Date, &d.Hadir, &d.Telat, &d.TidakHadir, &d.Libur); err != nil {
			return nil, apperror.Internal(err)
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *AttendanceRepo) CountsByUser(ctx context.Context, userIDs, dates []string) (map[string][4]int64, error) {
	out := make(map[string][4]int64)
	if len(userIDs) == 0 || len(dates) == 0 {
		return out, nil
	}
	rows, err := r.pool.Query(ctx, `
		SELECT user_id,
			COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '1') AS hadir,
			COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '2') AS telat,
			COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '3') AS tidak_hadir,
			COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '4') AS libur
		FROM absen_magang WHERE user_id = ANY($1) AND tanggal_hadir = ANY($2)
		GROUP BY user_id
	`, userIDs, dates)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var uid string
		var c [4]int64
		if err := rows.Scan(&uid, &c[0], &c[1], &c[2], &c[3]); err != nil {
			return nil, apperror.Internal(err)
		}
		out[uid] = c
	}
	return out, rows.Err()
}

func (r *AttendanceRepo) UpdateStatus(ctx context.Context, id string, statusHadir int32) error {
	raw, _ := json.Marshal(statusHadir)
	if _, err := r.pool.Exec(ctx, `UPDATE absen_magang SET status_hadir = $1 WHERE id = $2`, raw, id); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

func (r *AttendanceRepo) DeleteByID(ctx context.Context, id string) error {
	if _, err := r.pool.Exec(ctx, `DELETE FROM absen_magang WHERE id = $1`, id); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

func (r *AttendanceRepo) FindByIDs(ctx context.Context, ids []string) ([]domain.Absen, error) {
	if len(ids) == 0 {
		return []domain.Absen{}, nil
	}
	rows, err := r.pool.Query(ctx, `SELECT `+absenColsSQL+` FROM absen_magang WHERE id = ANY($1)`, ids)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	out := make([]domain.Absen, 0)
	for rows.Next() {
		a, err := scanAbsen(rows)
		if err != nil {
			return nil, apperror.Internal(err)
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

func (r *AttendanceRepo) DeleteByIDs(ctx context.Context, ids []string) (int64, error) {
	if len(ids) == 0 {
		return 0, nil
	}
	tag, err := r.pool.Exec(ctx, `DELETE FROM absen_magang WHERE id = ANY($1)`, ids)
	if err != nil {
		return 0, apperror.Internal(err)
	}
	return tag.RowsAffected(), nil
}

// ---------- Tasks ----------

const taskColsSQL = `id, user_id, email, task_name, description_task, link_input, deadline, status, jobs, departement, progress_link, progress_note`

var taskListSpec = ListSpec{
	From:    "FROM tasks",
	Base:    "TRUE",
	Columns: taskColsSQL,
	Search:  []string{"task_name", "email", "description_task", "departement"},
	Sort: map[string]string{
		"name":     "task_name",
		"email":    "email",
		"deadline": "deadline",
		"status":   "status",
		"created":  "id",
	},
	Filters:    map[string]string{"status": "status"},
	TieBreaker: "id DESC",
}

func scanTask(r pgx.Row) (domain.Task, error) {
	var t domain.Task
	err := r.Scan(
		&t.ID, &t.UserID, &t.Email, &t.TaskName, &t.DescriptionTask, &t.LinkInput,
		&t.Deadline, &t.Status, &t.Jobs, &t.Departement, &t.ProgressLink, &t.ProgressNote,
	)
	return t, err
}

type TaskRepo struct {
	pool *pgxpool.Pool
}

func NewTaskRepo(pool *pgxpool.Pool) *TaskRepo {
	return &TaskRepo{pool: pool}
}

func (r *TaskRepo) FindByID(ctx context.Context, id string) (*domain.Task, error) {
	t, err := scanTask(r.pool.QueryRow(ctx, `SELECT `+taskColsSQL+` FROM tasks WHERE id = $1`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, apperror.Internal(err)
	}
	return &t, nil
}

func (r *TaskRepo) Search(ctx context.Context, q domain.PageQuery, onlyUserID, onlyEmail string) (domain.Page[domain.Task], error) {
	return FetchPage(ctx, r.pool, taskListSpec, q, func(b *sqlBuilder) {
		if onlyUserID != "" || onlyEmail != "" {
			b.Write(" AND (user_id = ")
			b.Write(b.Bind(onlyUserID))
			b.Write(" OR email = ")
			b.Write(b.Bind(onlyEmail))
			b.Write(")")
		}
	}, scanTask)
}

func (r *TaskRepo) Insert(ctx context.Context, t domain.Task) error {
	id := t.ID
	if id == "" {
		id = core.NewObjectIDHex()
	}
	if _, err := r.pool.Exec(ctx,
		`INSERT INTO tasks (`+taskColsSQL+`) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
		id, t.UserID, t.Email, t.TaskName, t.DescriptionTask, t.LinkInput,
		t.Deadline, t.Status, t.Jobs, t.Departement, t.ProgressLink, t.ProgressNote,
	); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

func (r *TaskRepo) UpdateFields(ctx context.Context, id string, fields map[string]any) error {
	b := newSQLBuilder("UPDATE tasks SET ")
	added, err := buildUpdateAssignments(b, taskAllowedCols, fields, false)
	if err != nil {
		return err
	}
	if added == 0 {
		return nil
	}
	b.Write(" WHERE id = ")
	b.Write(b.Bind(id))
	if _, err := r.pool.Exec(ctx, b.sb.String(), b.args...); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

func (r *TaskRepo) SubmitProgress(ctx context.Context, id, progressLink, progressNote string) error {
	if _, err := r.pool.Exec(ctx,
		`UPDATE tasks SET progress_link = $1, progress_note = $2, status = 'Submitted' WHERE id = $3`,
		progressLink, progressNote, id,
	); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

func (r *TaskRepo) DeleteByID(ctx context.Context, id string) error {
	if _, err := r.pool.Exec(ctx, `DELETE FROM tasks WHERE id = $1`, id); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

func (r *TaskRepo) FindByIDs(ctx context.Context, ids []string) ([]domain.Task, error) {
	if len(ids) == 0 {
		return []domain.Task{}, nil
	}
	rows, err := r.pool.Query(ctx, `SELECT `+taskColsSQL+` FROM tasks WHERE id = ANY($1)`, ids)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	out := make([]domain.Task, 0)
	for rows.Next() {
		t, err := scanTask(rows)
		if err != nil {
			return nil, apperror.Internal(err)
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

func (r *TaskRepo) DeleteByIDs(ctx context.Context, ids []string) (int64, error) {
	if len(ids) == 0 {
		return 0, nil
	}
	tag, err := r.pool.Exec(ctx, `DELETE FROM tasks WHERE id = ANY($1)`, ids)
	if err != nil {
		return 0, apperror.Internal(err)
	}
	return tag.RowsAffected(), nil
}

// ---------- Support (faq) ----------

var faqListSpec = ListSpec{
	From:    "FROM faq",
	Base:    "TRUE",
	Columns: "id, no_ticket, name, email, message, status, created_at",
	Search:  []string{"no_ticket", "name", "email", "message"},
	Sort: map[string]string{
		"ticket":  "no_ticket",
		"name":    "name",
		"email":   "email",
		"status":  "status",
		"created": "id",
	},
	Filters:    map[string]string{"status": "status"},
	TieBreaker: "id DESC",
}

func scanFaq(r pgx.Row) (domain.Faq, error) {
	var f domain.Faq
	err := r.Scan(&f.ID, &f.NoTicket, &f.Name, &f.Email, &f.Message, &f.Status, &f.CreatedAt)
	return f, err
}

type SupportRepo struct {
	pool *pgxpool.Pool
}

func NewSupportRepo(pool *pgxpool.Pool) *SupportRepo {
	return &SupportRepo{pool: pool}
}

func (r *SupportRepo) Insert(ctx context.Context, f domain.Faq) error {
	id := f.ID
	if id == "" {
		id = core.NewObjectIDHex()
	}
	if _, err := r.pool.Exec(ctx,
		`INSERT INTO faq (id, no_ticket, name, email, message, status, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		id, f.NoTicket, f.Name, f.Email, f.Message, f.Status, f.CreatedAt,
	); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

func (r *SupportRepo) FindByID(ctx context.Context, id string) (*domain.Faq, error) {
	f, err := scanFaq(r.pool.QueryRow(ctx,
		`SELECT id, no_ticket, name, email, message, status, created_at FROM faq WHERE id = $1`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, apperror.Internal(err)
	}
	return &f, nil
}

func (r *SupportRepo) Search(ctx context.Context, q domain.PageQuery) (domain.Page[domain.Faq], error) {
	return FetchPage(ctx, r.pool, faqListSpec, q, nil, scanFaq)
}

func (r *SupportRepo) UpdateStatus(ctx context.Context, id, status string) error {
	if _, err := r.pool.Exec(ctx, `UPDATE faq SET status = $1 WHERE id = $2`, status, id); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

func (r *SupportRepo) FindByIDs(ctx context.Context, ids []string) ([]domain.Faq, error) {
	if len(ids) == 0 {
		return []domain.Faq{}, nil
	}
	rows, err := r.pool.Query(ctx, `SELECT id, no_ticket, name, email, message, status, created_at FROM faq WHERE id = ANY($1)`, ids)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	out := make([]domain.Faq, 0)
	for rows.Next() {
		f, err := scanFaq(rows)
		if err != nil {
			return nil, apperror.Internal(err)
		}
		out = append(out, f)
	}
	return out, rows.Err()
}

// ---------- Password Resets ----------

type ResetRepo struct {
	pool *pgxpool.Pool
}

func NewResetRepo(pool *pgxpool.Pool) *ResetRepo {
	return &ResetRepo{pool: pool}
}

func (r *ResetRepo) Insert(ctx context.Context, doc domain.ResetRecord) error {
	if _, err := r.pool.Exec(ctx,
		`INSERT INTO password_resets (jti, email, otp_digest, attempts, used, expires_at) VALUES ($1,$2,$3,$4,$5,$6)`,
		doc.JTI, doc.Email, doc.OTPDigest, doc.Attempts, doc.Used, doc.ExpiresAt,
	); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

func (r *ResetRepo) FindByJTI(ctx context.Context, jti string) (*domain.ResetRecord, error) {
	var rec domain.ResetRecord
	err := r.pool.QueryRow(ctx,
		`SELECT jti, email, otp_digest, attempts, used, expires_at FROM password_resets WHERE jti = $1`, jti,
	).Scan(&rec.JTI, &rec.Email, &rec.OTPDigest, &rec.Attempts, &rec.Used, &rec.ExpiresAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, apperror.Internal(err)
	}
	return &rec, nil
}

func (r *ResetRepo) IncrementAttempts(ctx context.Context, jti string) (int32, error) {
	var attempts int32
	err := r.pool.QueryRow(ctx,
		`UPDATE password_resets SET attempts = attempts + 1 WHERE jti = $1 RETURNING attempts`, jti,
	).Scan(&attempts)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil
	}
	if err != nil {
		return 0, apperror.Internal(err)
	}
	return attempts, nil
}

func (r *ResetRepo) MarkUsed(ctx context.Context, jti string) (bool, error) {
	tag, err := r.pool.Exec(ctx, `UPDATE password_resets SET used = TRUE WHERE jti = $1 AND used = FALSE`, jti)
	if err != nil {
		return false, apperror.Internal(err)
	}
	return tag.RowsAffected() == 1, nil
}

// ---------- Sessions (refresh tokens) ----------

type SessionRepo struct {
	pool *pgxpool.Pool
}

func NewSessionRepo(pool *pgxpool.Pool) *SessionRepo {
	return &SessionRepo{pool: pool}
}

func (r *SessionRepo) Insert(ctx context.Context, doc domain.SessionRecord) error {
	if _, err := r.pool.Exec(ctx,
		`INSERT INTO sessions (token_hash, family_id, user_id, session_expires_at, used, used_at) VALUES ($1,$2,$3,$4,$5,$6)`,
		doc.TokenHash, doc.FamilyID, doc.UserID, doc.SessionExpiresAt, doc.Used, doc.UsedAt,
	); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

func (r *SessionRepo) FindByHash(ctx context.Context, tokenHash string) (*domain.SessionRecord, error) {
	var s domain.SessionRecord
	err := r.pool.QueryRow(ctx,
		`SELECT token_hash, family_id, user_id, session_expires_at, used, used_at FROM sessions WHERE token_hash = $1`, tokenHash,
	).Scan(&s.TokenHash, &s.FamilyID, &s.UserID, &s.SessionExpiresAt, &s.Used, &s.UsedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, apperror.Internal(err)
	}
	return &s, nil
}

func (r *SessionRepo) MarkUsed(ctx context.Context, tokenHash string) (bool, error) {
	tag, err := r.pool.Exec(ctx,
		`UPDATE sessions SET used = TRUE, used_at = now() WHERE token_hash = $1 AND used = FALSE`, tokenHash)
	if err != nil {
		return false, apperror.Internal(err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *SessionRepo) DeleteFamily(ctx context.Context, familyID string) error {
	if _, err := r.pool.Exec(ctx, `DELETE FROM sessions WHERE family_id = $1`, familyID); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

func PurgeExpired(ctx context.Context, pool *pgxpool.Pool) (int64, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	sTag, err := pool.Exec(ctx, `DELETE FROM sessions WHERE session_expires_at < now()`)
	if err != nil {
		return 0, apperror.Internal(err)
	}
	rTag, err := pool.Exec(ctx, `DELETE FROM password_resets WHERE expires_at < now()`)
	if err != nil {
		return 0, apperror.Internal(err)
	}
	return sTag.RowsAffected() + rTag.RowsAffected(), nil
}
