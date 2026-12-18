import { z } from "zod";

export const PermissionDtoSchema = z.object({
  key: z.string(),
  module: z.string(),
  admin_only: z.boolean(),
});
export type PermissionDto = z.infer<typeof PermissionDtoSchema>;

export const DepartmentDtoSchema = z.object({
  id: z.string().nullable().optional(),
  name: z.string(),
});
export type DepartmentDto = z.infer<typeof DepartmentDtoSchema>;

export const RoleDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  department_id: z.string(),
  permissions: z.array(z.string()),
});
export type RoleDto = z.infer<typeof RoleDtoSchema>;

export const RbacCatalogDtoSchema = z.object({
  result: z.string(),
  permissions: z.array(PermissionDtoSchema),
  departments: z.array(DepartmentDtoSchema),
  roles: z.array(RoleDtoSchema),
});
export type RbacCatalogDto = z.infer<typeof RbacCatalogDtoSchema>;

export const RolePermissionsRequestDtoSchema = z.object({
  permissions: z.array(z.string()),
});
export type RolePermissionsRequestDto = z.infer<typeof RolePermissionsRequestDtoSchema>;

export const UserPermissionsDtoSchema = z.object({
  result: z.string(),
  role_id: z.string().nullable().optional(),
  role: z.array(z.string()),
  grants: z.array(z.string()),
  revokes: z.array(z.string()),
  effective: z.array(z.string()),
});
export type UserPermissionsDto = z.infer<typeof UserPermissionsDtoSchema>;

export const OverrideItemDtoSchema = z.object({
  permission: z.string(),
  effect: z.enum(["grant", "revoke"]),
});
export type OverrideItemDto = z.infer<typeof OverrideItemDtoSchema>;

export const UserOverridesRequestDtoSchema = z.object({
  overrides: z.array(OverrideItemDtoSchema),
});
export type UserOverridesRequestDto = z.infer<typeof UserOverridesRequestDtoSchema>;
