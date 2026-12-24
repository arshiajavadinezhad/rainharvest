export type AlertType =
  | "WaterQualityBad"
  | "TankLow"
  | "DeviceOffline"
  | "UnexpectedFlow"
  | "PumpNoFlow"

export type AlertSeverity =
  | "Warning"
  | "Critical"

export interface Alert {
  id: string
  deviceId: string

  type: AlertType
  severity: AlertSeverity

  message: string

  raisedAt: string
  resolvedAt: string | null

  acknowledgedAt: string | null
  acknowledgedBy: string | null
}

export type AlertStatusFilter =
  | "all"
  | "active"
  | "resolved"

export type AlertSeverityFilter =
  | "all"
  | AlertSeverity

export type AlertAcknowledgmentFilter =
  | "all"
  | "acknowledged"
  | "unacknowledged"