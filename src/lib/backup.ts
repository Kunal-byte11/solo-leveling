// When the user last exported a backup. Kept on this device only; it is just a reminder.
export const LAST_EXPORT_KEY = "solo-last-export-day";
export const BACKUP_REMINDER_DAYS = 7;

export function markExported(day: string): void {
  window.localStorage.setItem(LAST_EXPORT_KEY, day);
  window.dispatchEvent(new StorageEvent("storage", { key: LAST_EXPORT_KEY }));
}

export function subscribeExport(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

export const readLastExport = (): string | null => window.localStorage.getItem(LAST_EXPORT_KEY);
