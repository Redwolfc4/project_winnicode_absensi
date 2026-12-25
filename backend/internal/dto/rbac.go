package dto

type RolePermissionsRequest struct {
	Permissions []string `json:"permissions"`
}

type OverrideItemRequest struct {
	Permission string `json:"permission"`
	Effect     string `json:"effect"`
}

type UserOverridesRequest struct {
	Overrides []OverrideItemRequest `json:"overrides"`
}

type MyPermissionsResponse struct {
	Result      string   `json:"result"`
	Permissions []string `json:"permissions"`
}

type PermissionCatalogItem struct {
	Key       string `json:"key"`
	Module    string `json:"module"`
	AdminOnly bool   `json:"admin_only"`
}

type DepartmentCatalogItem struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type RoleCatalogItem struct {
	ID           string   `json:"id"`
	Name         string   `json:"name"`
	DepartmentID string   `json:"department_id"`
	Permissions  []string `json:"permissions"`
}

type RbacCatalogResponse struct {
	Result      string                  `json:"result"`
	Permissions []PermissionCatalogItem `json:"permissions"`
	Departments []DepartmentCatalogItem `json:"departments"`
	Roles       []RoleCatalogItem       `json:"roles"`
}

type UserPermissionsResponse struct {
	Result    string   `json:"result"`
	RoleID    *string  `json:"role_id"`
	Role      []string `json:"role"`
	Grants    []string `json:"grants"`
	Revokes   []string `json:"revokes"`
	Effective []string `json:"effective"`
}

