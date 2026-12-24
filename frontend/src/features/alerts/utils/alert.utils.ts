import type {
  Alert,
  AlertType,
} from "@/types/alert.types"

export const ALERT_TYPE_LABELS: Record<
  AlertType,
  string
> = {
  WaterQualityBad: "Water Quality Warning",
  TankLow: "Low Tank Level",
  DeviceOffline: "Device Offline",
  UnexpectedFlow: "Unexpected Water Flow",
  PumpNoFlow: "Pump Running Without Flow",
}

export function getAlertTitle(
  type: AlertType
): string {
  return ALERT_TYPE_LABELS[type] ?? type
}

export function isAlertActive(
  alert: Alert
): boolean {
  return alert.resolvedAt === null
}

export function isAlertAcknowledged(
  alert: Alert
): boolean {
  return alert.acknowledgedAt !== null
}

export function formatAlertDate(
  value: string | null
): string {
  if (!value) return "—"

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return "—"
  }

  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export function sortAlerts(
  alerts: Alert[]
): Alert[] {
  return [...alerts].sort((a, b) => {
    const aActive = isAlertActive(a)
    const bActive = isAlertActive(b)

    if (aActive !== bActive) {
      return aActive ? -1 : 1
    }

    return (
      new Date(b.raisedAt).getTime() -
      new Date(a.raisedAt).getTime()
    )
  })
}

export function calculateAlertStats(
  alerts: Alert[]
) {
  const active = alerts.filter(isAlertActive)

  return {
    total: alerts.length,

    active: active.length,

    critical: active.filter(
      (alert) => alert.severity === "Critical"
    ).length,

    unacknowledged: active.filter(
      (alert) => !isAlertAcknowledged(alert)
    ).length,

    resolved: alerts.filter(
      (alert) => !isAlertActive(alert)
    ).length,
  }
}