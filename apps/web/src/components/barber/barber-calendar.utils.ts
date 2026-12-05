export const APPOINTMENT_STATUSES = {
  PENDING: {
    label: "Pendente",
    className:
      "border-amber-300 bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100",
  },
  CONFIRMED: {
    label: "Confirmada",
    className:
      "border-blue-300 bg-blue-100 text-blue-950 dark:bg-blue-950 dark:text-blue-100",
  },
  COMPLETED: {
    label: "Concluída",
    className:
      "border-emerald-300 bg-emerald-100 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100",
  },
  EXPIRED: {
    label: "Expirada",
    className:
      "border-slate-400 bg-slate-200 text-slate-950 dark:bg-slate-800 dark:text-slate-100",
  },
  NO_SHOW: {
    label: "Falta",
    className:
      "border-violet-400 bg-violet-100 text-violet-950 dark:bg-violet-950 dark:text-violet-100",
  },
  CANCELLED: {
    label: "Cancelada",
    className:
      "border-red-300 bg-red-100 text-red-950 line-through dark:bg-red-950 dark:text-red-100",
  },
} as const;

export function appointmentStatusPresentation(status: string) {
  return (
    APPOINTMENT_STATUSES[status as keyof typeof APPOINTMENT_STATUSES] ?? {
      label: status,
      className: "border-border bg-muted text-foreground",
    }
  );
}

export function shiftCalendarDate(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
}
