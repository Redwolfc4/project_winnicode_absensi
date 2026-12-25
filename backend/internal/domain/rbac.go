package domain

import "sort"

type PermissionDef struct {
	Key       string
	Module    string
	AdminOnly bool
}

const (
	SuperuserDepartment = "Superuser"
	SuperuserRole       = "Superuser"
	DefaultDepartment   = "Umum"
	DefaultRole         = "Default"
	SubAdminRole        = "Sub Admin"
	RbacManage          = "rbac.manage"
)

var Catalog = []PermissionDef{
	{Key: "absensi.read", Module: "absensi", AdminOnly: false},
	{Key: "absensi.write", Module: "absensi", AdminOnly: false},
	{Key: "riwayat.read", Module: "riwayat", AdminOnly: false},
	{Key: "riwayat.manage", Module: "riwayat", AdminOnly: true},
	{Key: "tasks.read", Module: "tasks", AdminOnly: false},
	{Key: "tasks.manage", Module: "tasks", AdminOnly: true},
	{Key: "profil.manage", Module: "profil", AdminOnly: false},
	{Key: "bantuan.create", Module: "bantuan", AdminOnly: false},
	{Key: "bantuan.manage", Module: "bantuan", AdminOnly: true},
	{Key: "users.read", Module: "users", AdminOnly: true},
	{Key: "users.manage", Module: "users", AdminOnly: true},
	{Key: "admin.manage", Module: "admin", AdminOnly: true},
	{Key: "export.csv", Module: "export", AdminOnly: true},
	{Key: RbacManage, Module: "rbac", AdminOnly: true},
	{Key: "pengaturan.view", Module: "pengaturan", AdminOnly: false},
}

type ResolvedPermissions struct {
	Role      []string `json:"role"`
	Grants    []string `json:"grants"`
	Revokes   []string `json:"revokes"`
	Effective []string `json:"effective"`
}

func ResolvePermissions(role, grants, revokes map[string]struct{}) ResolvedPermissions {
	effectiveSet := make(map[string]struct{}, len(role)+len(grants))
	for k := range role {
		effectiveSet[k] = struct{}{}
	}
	for k := range grants {
		effectiveSet[k] = struct{}{}
	}
	for k := range revokes {
		delete(effectiveSet, k)
	}
	return ResolvedPermissions{
		Role:      sortedKeys(role),
		Grants:    sortedKeys(grants),
		Revokes:   sortedKeys(revokes),
		Effective: sortedKeys(effectiveSet),
	}
}

func sortedKeys(m map[string]struct{}) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

func DefaultRoleKeys() []string {
	var out []string
	for _, p := range Catalog {
		if !p.AdminOnly {
			out = append(out, p.Key)
		}
	}
	return out
}

func SuperuserRoleKeys() []string {
	out := make([]string, 0, len(Catalog))
	for _, p := range Catalog {
		out = append(out, p.Key)
	}
	return out
}

func SubAdminRoleKeys() []string {
	var out []string
	for _, p := range Catalog {
		if p.AdminOnly && p.Key != RbacManage {
			out = append(out, p.Key)
		}
	}
	return out
}

