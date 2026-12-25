import { z } from "zod";

export const PermissionDtoSchema = z.object({
  key: z.string(),
  module: z.string(),
  admin_only: z.boolean(),
});
export type {
  DepartmentDto,
  OverrideItemDto,
  PermissionDto,
  RbacCatalogDto,
  RoleDto,
  RolePermissionsRequestDto,
  UserOverridesRequestDto,
  UserPermissionsDto,
} from "../types/dto/rbac";

export const DepartmentDtoSchema = z.object({
  id: z.string().nullable().optional(),
  name: z.string(),
});


export const RoleDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  department_id: z.string(),
  permissions: z.array(z.string()),
});


export const RbacCatalogDtoSchema = z.object({
  result: z.string(),
  permissions: z.array(PermissionDtoSchema),
  departments: z.array(DepartmentDtoSchema),
  roles: z.array(RoleDtoSchema),
});


export const RolePermissionsRequestDtoSchema = z.object({
  permissions: z.array(z.string()),
});


export const UserPermissionsDtoSchema = z.object({
  result: z.string(),
  role_id: z.string().nullable().optional(),
  role: z.array(z.string()),
  grants: z.array(z.string()),
  revokes: z.array(z.string()),
  effective: z.array(z.string()),
});


export const OverrideItemDtoSchema = z.object({
  permission: z.string(),
  effect: z.enum(["grant", "revoke"]),
});


export const UserOverridesRequestDtoSchema = z.object({
  overrides: z.array(OverrideItemDtoSchema),
});

