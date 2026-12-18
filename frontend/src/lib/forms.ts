/** Fokus ke field pertama yang error menurut urutan field di form (nama = atribut `name` kontrol). */
export function focusFirstError(form: HTMLFormElement | null, order: string[], errors: Record<string, string>) {
  if (!form) return;
  for (const key of order) {
    if (!errors[key]) continue;
    const el = form.elements.namedItem(key);
    if (el instanceof HTMLElement) {
      el.focus();
      return;
    }
  }
}
