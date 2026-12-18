"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import AppShell from "../../components/AppShell";
import RequirePermission from "../../components/auth/RequirePermission";
import { getDictionary } from "../../languages";
import { apiFetch, fetchDashboard, useMeQuery } from "../../lib/api";
import { useLanguage } from "../../lib/useLanguage";
import type { User } from "../../models";
import { ApiMessageDtoSchema } from "../../dto/common";
import {
  RbacCatalogDtoSchema,
  UserPermissionsDtoSchema,
  type PermissionDto,
  type RoleDto,
  type UserPermissionsDto,
} from "../../dto/rbac";

const card =
  "rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4";
const inputCls =
  "rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm";
const btnCls =
  "rounded-xl bg-[#ff66c4] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#fa1fa6] disabled:opacity-50";

function groupByModule(perms: PermissionDto[]): [string, PermissionDto[]][] {
  const map = new Map<string, PermissionDto[]>();
  for (const p of perms) {
    const arr = map.get(p.module) ?? [];
    arr.push(p);
    map.set(p.module, arr);
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
}

function RoleMatrix({
  permissions,
  selected,
  onToggle,
  disabled,
  adminLabel,
}: {
  permissions: PermissionDto[];
  selected: Set<string>;
  onToggle: (key: string, checked: boolean) => void;
  disabled?: boolean;
  adminLabel: string;
}) {
  return (
    <div className="space-y-4">
      {groupByModule(permissions).map(([module, items]) => (
        <div key={module}>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">{module}</h4>
          <div className="grid gap-2 sm:grid-cols-2">
            {items.map((p) => (
              <label key={p.key} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selected.has(p.key)}
                  disabled={disabled}
                  onChange={(e) => onToggle(p.key, e.target.checked)}
                  className="h-4 w-4 accent-pink-500"
                />
                <span className="font-mono text-xs">{p.key}</span>
                {p.admin_only && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                    {adminLabel}
                  </span>
                )}
              </label>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function RbacPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const meQuery = useMeQuery();
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.rbac;

  const [tab, setTab] = useState<"roles" | "users">("roles");
  const [deptId, setDeptId] = useState("");
  const [roleId, setRoleId] = useState("");
  const [prevRoleId, setPrevRoleId] = useState("");
  const [prevPermsKey, setPrevPermsKey] = useState("");
  const [roleDraft, setRoleDraft] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [overrides, setOverrides] = useState<Map<string, "grant" | "revoke">>(new Map());

  useEffect(() => {
    if (meQuery.isError) router.push("/sign-in");
  }, [meQuery.isError, router]);

  const catalogQuery = useQuery({
    queryKey: ["rbac", "catalog"],
    queryFn: () => apiFetch("/api/rbac/catalog", {}, RbacCatalogDtoSchema),
  });
  const catalog = catalogQuery.data;
  const departments = useMemo(() => catalog?.departments ?? [], [catalog]);
  const effectiveDeptId = deptId || departments[0]?.id || "";
  const roles = useMemo(
    () => (catalog?.roles ?? []).filter((r) => !effectiveDeptId || r.department_id === effectiveDeptId),
    [catalog, effectiveDeptId],
  );
  const selectedRole: RoleDto | undefined = roles.find((r) => r.id === roleId) ?? roles[0];

  // Sinkronkan draft saat role berganti (pola penyesuaian state saat render, hindari effect).
  if (selectedRole && selectedRole.id !== prevRoleId) {
    setPrevRoleId(selectedRole.id);
    setRoleId(selectedRole.id);
    setRoleDraft(new Set(selectedRole.permissions));
  }

  const invalidateRbac = () => {
    void queryClient.invalidateQueries({ queryKey: ["rbac"] });
  };

  const saveRoleMutation = useMutation({
    mutationFn: (payload: { permissions: string[] }) =>
      apiFetch(`/api/rbac/roles/${selectedRole?.id}/permissions`, {
        method: "POST",
        body: JSON.stringify(payload),
      }, ApiMessageDtoSchema),
    onSuccess: invalidateRbac,
  });

  const usersQuery = useQuery({
    queryKey: ["rbac", "users", deferredSearch],
    queryFn: () =>
      fetchDashboard(`q=${encodeURIComponent(deferredSearch)}&scope=all`),
    enabled: tab === "users",
  });
  const userList = usersQuery.data?.interns ?? [];

  const userPermsQuery = useQuery({
    queryKey: ["rbac", "user-permissions", selectedUser?.id],
    queryFn: () =>
      apiFetch(`/api/rbac/users/${selectedUser!.id}/permissions`, {}, UserPermissionsDtoSchema),
    enabled: !!selectedUser,
  });

  const permsData: UserPermissionsDto | undefined = userPermsQuery.data;
  const permsKey =
    selectedUser && permsData
      ? `${selectedUser.id}:${permsData.grants.join(",")}|${permsData.revokes.join(",")}`
      : "";
  if (permsKey && permsKey !== prevPermsKey && permsData) {
    setPrevPermsKey(permsKey);
    const next = new Map<string, "grant" | "revoke">();
    for (const k of permsData.grants) next.set(k, "grant");
    for (const k of permsData.revokes) next.set(k, "revoke");
    setOverrides(next);
  }

  const saveUserMutation = useMutation({
    mutationFn: (payload: { overrides: { permission: string; effect: "grant" | "revoke" }[] }) =>
      apiFetch(`/api/rbac/users/${selectedUser!.id}/permissions`, {
        method: "POST",
        body: JSON.stringify(payload),
      }, ApiMessageDtoSchema),
    onSuccess: invalidateRbac,
  });

  const effectivePreview = useMemo(() => {
    const data = userPermsQuery.data;
    if (!data) return new Set<string>();
    const eff = new Set(data.role);
    for (const [key, effect] of overrides) {
      if (effect === "grant") eff.add(key);
      else eff.delete(key);
    }
    return eff;
  }, [userPermsQuery.data, overrides]);

  const isSuperuserRole = selectedRole?.name === "Superuser";
  const permissions = catalog?.permissions ?? [];

  return (
    <AppShell user={meQuery.data || null} title={t.title}>
      <RequirePermission permission="rbac.manage">
        <div className="space-y-5">
          <p className="text-sm text-slate-500">{t.subtitle}</p>

          <div className="flex gap-2" role="tablist" aria-label={t.title}>
            {(
              [
                ["roles", t.tabRoles],
                ["users", t.tabUsers],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
                  tab === key
                    ? "bg-[#ff66c4] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-pink-50 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "roles" ? (
            <div className={card}>
              {catalogQuery.isLoading ? (
                <p className="text-sm text-slate-500">{dict.table.loading}</p>
              ) : departments.length === 0 ? (
                <p className="text-sm text-slate-500">{t.noDepartment}</p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-3">
                    <label className="text-sm">
                      <span className="mr-2 font-medium">{t.department}</span>
                      <select value={effectiveDeptId} onChange={(e) => { setDeptId(e.target.value); setRoleId(""); }} className={inputCls}>
                        {departments.map((d) => (
                          <option key={d.id ?? d.name} value={d.id ?? ""}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm">
                      <span className="mr-2 font-medium">{t.role}</span>
                      <select value={selectedRole?.id ?? ""} onChange={(e) => setRoleId(e.target.value)} className={inputCls}>
                        {roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {roles.length === 0 ? (
                    <p className="text-sm text-slate-500">{t.noRole}</p>
                  ) : (
                    <>
                      {isSuperuserRole && <p className="text-sm text-amber-600">{t.superuserLocked}</p>}
                      <RoleMatrix
                        permissions={permissions}
                        selected={roleDraft}
                        disabled={isSuperuserRole || saveRoleMutation.isPending}
                        adminLabel={t.adminOnly}
                        onToggle={(key, checked) => {
                          setRoleDraft((prev) => {
                            const next = new Set(prev);
                            if (checked) next.add(key);
                            else next.delete(key);
                            return next;
                          });
                        }}
                      />
                      {!isSuperuserRole && (
                        <div>
                          <button
                            type="button"
                            disabled={saveRoleMutation.isPending || !selectedRole}
                            onClick={() => saveRoleMutation.mutate({ permissions: [...roleDraft] })}
                            className={btnCls}
                          >
                            {saveRoleMutation.isSuccess ? t.saved : t.save}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className={card}>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.searchUser}
                className={`${inputCls} w-full max-w-sm`}
                aria-label={t.searchUser}
              />
              <div className="grid gap-2 sm:grid-cols-2">
                {userList.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setSelectedUser(u)}
                    className={`rounded-xl border px-3 py-2 text-left text-sm transition ${
                      selectedUser?.id === u.id
                        ? "border-pink-400 bg-pink-50 dark:bg-pink-950/40"
                        : "border-slate-200 hover:border-pink-300 dark:border-slate-700"
                    }`}
                  >
                    <span className="font-medium">{u.name}</span>{" "}
                    <span className="text-slate-500">· {u.email}</span>
                  </button>
                ))}
              </div>

              {!selectedUser ? (
                <p className="text-sm text-slate-500">{t.selectUser}</p>
              ) : userPermsQuery.isLoading || !catalog ? (
                <p className="text-sm text-slate-500">{dict.table.loading}</p>
              ) : (
                <>
                  <div className="space-y-4">
                    {groupByModule(permissions).map(([module, items]) => (
                      <div key={module}>
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">{module}</h4>
                        <div className="space-y-2">
                          {items.map((p) => {
                            const mode = overrides.get(p.key) ?? "inherit";
                            const revokeDisabled = p.key === "rbac.manage";
                            return (
                              <div key={p.key} className="flex flex-wrap items-center gap-3 text-sm">
                                <span className="font-mono text-xs w-44">{p.key}</span>
                                <select
                                  value={mode}
                                  aria-label={p.key}
                                  disabled={saveUserMutation.isPending}
                                  onChange={(e) => {
                                    const value = e.target.value as "inherit" | "grant" | "revoke";
                                    setOverrides((prev) => {
                                      const next = new Map(prev);
                                      if (value === "inherit") next.delete(p.key);
                                      else next.set(p.key, value);
                                      return next;
                                    });
                                  }}
                                  className={inputCls}
                                >
                                  <option value="inherit">{t.inherit}</option>
                                  <option value="grant">{t.grant}</option>
                                  <option value="revoke" disabled={revokeDisabled}>
                                    {t.revoke}
                                  </option>
                                </select>
                                <span className={`text-xs font-medium ${effectivePreview.has(p.key) ? "text-emerald-600" : "text-slate-400"}`}>
                                  {t.effective}: {effectivePreview.has(p.key) ? "✔" : "—"}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div>
                    <button
                      type="button"
                      disabled={saveUserMutation.isPending}
                      onClick={() =>
                        saveUserMutation.mutate({
                          overrides: [...overrides].map(([permission, effect]) => ({ permission, effect })),
                        })
                      }
                      className={btnCls}
                    >
                      {saveUserMutation.isSuccess ? t.saved : t.save}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </RequirePermission>
    </AppShell>
  );
}
