import type { z } from "zod";
import type {
  DepartmentDtoSchema,
  OverrideItemDtoSchema,
  PermissionDtoSchema,
  RbacCatalogDtoSchema,
  RoleDtoSchema,
  RolePermissionsRequestDtoSchema,
  UserOverridesRequestDtoSchema,
  UserPermissionsDtoSchema,
} from "../../dto/rbac";

export type PermissionDto = z.infer<typeof PermissionDtoSchema>;
export type DepartmentDto = z.infer<typeof DepartmentDtoSchema>;
export type RoleDto = z.infer<typeof RoleDtoSchema>;
export type RbacCatalogDto = z.infer<typeof RbacCatalogDtoSchema>;
export type RolePermissionsRequestDto = z.infer<typeof RolePermissionsRequestDtoSchema>;
export type UserPermissionsDto = z.infer<typeof UserPermissionsDtoSchema>;
export type OverrideItemDto = z.infer<typeof OverrideItemDtoSchema>;
export type UserOverridesRequestDto = z.infer<typeof UserOverridesRequestDtoSchema>;

