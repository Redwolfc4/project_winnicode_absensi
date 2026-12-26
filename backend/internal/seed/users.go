package seed

import (
	"context"

	"absensiku/internal/core"
	"absensiku/internal/data"
	"absensiku/internal/domain"
	"absensiku/internal/repository"
	"absensiku/internal/service"
)

const DemoDefaultPassword = "SeedUser#2026"

type userSpec struct {
	Nama        string
	Email       string
	Departement string
	Jobs        string
	Role        int32
	NIP         string
	NIK         string
	NoHP        string
	Alamat      string
	AsalSekolah string
}

// 👤 Daftar akun demo awal untuk /dashboard & /kelola-pengguna.
var defaultUserSpecs = []userSpec{
	{
		Nama:        data.DefaultAdminName,
		Email:       data.DefaultAdminEmail,
		Departement: data.DefaultAdminDept,
		Jobs:        data.DefaultAdminJob,
		Role:        1,
		NIP:         "202612260001",
		NIK:         "3271010101900001",
		NoHP:        "081200000001",
		Alamat:      "Kantor Pusat AbsensiKu, Bandung",
	},
	{
		Nama:        "Raka Pratama (Sub Admin IT)",
		Email:       "subadmin.it@absensiku.test",
		Departement: "IT",
		Jobs:        "Sub Admin",
		Role:        2,
		NIP:         "202612260002",
		NIK:         "3271010101980001",
		NoHP:        "081210000001",
		Alamat:      "Jl. Merdeka No. 10, Bandung",
	},
	{
		Nama:        "Nadia Putri (Sub Admin HRD)",
		Email:       "subadmin.hrd@absensiku.test",
		Departement: "HRD",
		Jobs:        "Sub Admin",
		Role:        2,
		NIP:         "202612260003",
		NIK:         "3271010101970002",
		NoHP:        "081210000002",
		Alamat:      "Jl. Asia Afrika No. 22, Bandung",
	},
	{
		Nama:        "Andi Wijaya",
		Email:       "andi.karyawan@absensiku.test",
		Departement: "IT",
		Jobs:        "Karyawan",
		Role:        3,
		NIP:         "202612260004",
		NIK:         "3271010505990003",
		NoHP:        "081210000003",
		Alamat:      "Jl. Soekarno Hatta No. 45, Bandung",
	},
	{
		Nama:        "Siti Rahmawati",
		Email:       "siti.karyawan@absensiku.test",
		Departement: "HRD",
		Jobs:        "Karyawan",
		Role:        3,
		NIP:         "202612260005",
		NIK:         "3271010808990004",
		NoHP:        "081210000004",
		Alamat:      "Jl. Dago No. 18, Bandung",
	},
	{
		Nama:        "Budi Santoso",
		Email:       "budi.magang@absensiku.test",
		Departement: "IT",
		Jobs:        "Magang",
		Role:        3,
		NIP:         "202612260006",
		NIK:         "3271011212040005",
		NoHP:        "081210000005",
		Alamat:      "Jl. Buah Batu No. 7, Bandung",
		AsalSekolah: "SMK Negeri 1 Bandung",
	},
	{
		Nama:        "Rina Maharani",
		Email:       "rina.magang@absensiku.test",
		Departement: "UI/UX",
		Jobs:        "Magang",
		Role:        3,
		NIP:         "202612260007",
		NIK:         "3271011503040006",
		NoHP:        "081210000006",
		Alamat:      "Jl. Setiabudi No. 88, Bandung",
		AsalSekolah: "Universitas Pendidikan Indonesia",
	},
	{
		Nama:        "Dimas Saputra",
		Email:       "dimas.magang@absensiku.test",
		Departement: "Marketing",
		Jobs:        "Magang",
		Role:        3,
		NIP:         "202612260008",
		NIK:         "3271012007040007",
		NoHP:        "081210000007",
		Alamat:      "Jl. Riau No. 31, Bandung",
		AsalSekolah: "Politeknik Negeri Bandung",
	},
}

// 👤 seedUsers seeds demo Sub Admin, Karyawan, and Magang accounts for /dashboard and /kelola-pengguna.
func seedUsers(ctx context.Context, svc *service.AppServices, rbac *repository.RbacRepo) (map[string]domain.User, int, error) {
	today := core.JakartaDate(core.NowJakarta())
	startLabel := core.FormatDateLabel(today.AddDate(0, -1, 0))
	endLabel := core.FormatDateLabel(today.AddDate(1, 0, 0))
	pwHash := core.HashPassword(DemoDefaultPassword)

	userByEmail := make(map[string]domain.User, len(defaultUserSpecs))
	created := 0
	for _, sp := range defaultUserSpecs {
		existing, err := svc.Users.FindByEmail(ctx, sp.Email)
		if err != nil {
			return nil, created, err
		}
		if existing != nil {
			if existing.NIP == "" && sp.NIP != "" {
				_ = svc.Users.UpdateFields(ctx, existing.ID, map[string]any{"nip": sp.NIP})
				existing.NIP = sp.NIP
			}
			userByEmail[sp.Email] = *existing
			continue
		}
		hash := pwHash
		if sp.Role == 1 && sp.Email == data.DefaultAdminEmail && svc.Config.DefaultAdminPassword != "" {
			hash = core.HashPassword(svc.Config.DefaultAdminPassword)
		}
		u := domain.User{
			Nama:            sp.Nama,
			Email:           sp.Email,
			Password:        hash,
			Departement:     sp.Departement,
			Jobs:            sp.Jobs,
			Role:            sp.Role,
			PhotoProfile:    data.DefaultAvatarURL,
			NIP:             sp.NIP,
			NIK:             sp.NIK,
			NoHP:            sp.NoHP,
			Alamat:          sp.Alamat,
			AsalSekolah:     sp.AsalSekolah,
			MulaiKerja:      startLabel,
			AkhirKerja:      endLabel,
			WaktuAwalKerja:  data.DefaultWorkStart,
			WaktuAkhirKerja: data.DefaultWorkEnd,
		}
		if err := service.AssignNewUserRbac(ctx, rbac, &u); err != nil {
			return nil, created, err
		}
		id, err := svc.Users.Insert(ctx, u)
		if err != nil {
			return nil, created, err
		}
		u.ID = id
		userByEmail[sp.Email] = u
		created++
	}
	return userByEmail, created, nil
}
