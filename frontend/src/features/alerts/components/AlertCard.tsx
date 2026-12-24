import {
  FlaskConical,
  Droplets,
  WifiOff,
  CircleAlert,
  Clock,
  CheckCheck,
  LoaderCircle,
  ExternalLink,
  Waves,
  Gauge,
  type LucideIcon,
} from "lucide-react"

import { Link } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

import { useAcknowledgeAlert } from "@/hooks/useAlerts"

import AlertSeverityBadge from "./AlertSeverityBadge"
import AlertStatusBadge from "./AlertStatusBadge"

import {
  getAlertTitle,
  formatAlertDate,
  isAlertAcknowledged,
  isAlertActive,
} from "@/features/alerts/utils/alert.utils"

import type {
  Alert,
  AlertType,
} from "@/types/alert.types"

interface AlertCardProps {
  alert: Alert
  deviceName?: string
}

const alertIcons: Record<AlertType, LucideIcon> = {
  WaterQualityBad: FlaskConical,
  TankLow: Droplets,
  DeviceOffline: WifiOff,
  UnexpectedFlow: Waves,
  PumpNoFlow: Gauge,
}

export default function AlertCard({
  alert,
  deviceName,
}: AlertCardProps) {
  const acknowledgeMutation =
    useAcknowledgeAlert()

  const Icon =
    alertIcons[alert.type] ??
    CircleAlert

  const isCritical =
    alert.severity === "Critical"

  const isActive = isAlertActive(alert)

  const isAcknowledged =
    isAlertAcknowledged(alert)

  function handleAcknowledge() {
    if (
      isAcknowledged ||
      acknowledgeMutation.isPending
    ) {
      return
    }

    acknowledgeMutation.mutate(alert.id)
  }

  return (
    <Card
      className={`border-l-4 ${
        !isActive
          ? "border-l-emerald-500"
          : isCritical
            ? "border-l-red-500"
            : "border-l-amber-500"
      }`}
    >
      <CardContent className="space-y-4 p-5">

        <div className="flex flex-wrap items-start gap-4">

          <div
            className={`flex size-12 shrink-0 items-center justify-center rounded-xl ${
              isCritical
                ? "bg-red-50 text-red-600"
                : "bg-amber-50 text-amber-600"
            }`}
          >
            <Icon className="size-6" />
          </div>

          <div className="min-w-0 flex-1 space-y-2">

            <div className="flex flex-wrap items-center gap-2">

              <h3 className="font-semibold text-slate-900">
                {getAlertTitle(alert.type)}
              </h3>

              <AlertSeverityBadge
                severity={alert.severity}
              />

            </div>

            <p className="text-sm text-slate-600">
              {alert.message}
            </p>

            <Link
              to={`/devices/${encodeURIComponent(alert.deviceId)}`}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:underline"
            >
              {deviceName ?? alert.deviceId}

              <ExternalLink className="size-3.5" />
            </Link>

          </div>

        </div>

        <AlertStatusBadge alert={alert} />

        <div className="grid grid-cols-1 gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-3">

          <div className="space-y-1">
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <Clock className="size-3.5" />
              Raised At
            </p>

            <p className="text-sm font-medium text-slate-700">
              {formatAlertDate(alert.raisedAt)}
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-xs text-slate-500">
              Resolved At
            </p>

            <p className="text-sm font-medium text-slate-700">
              {formatAlertDate(alert.resolvedAt)}
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-xs text-slate-500">
              Acknowledged At
            </p>

            <p className="text-sm font-medium text-slate-700">
              {formatAlertDate(
                alert.acknowledgedAt
              )}
            </p>
          </div>

        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">

          <p className="text-xs text-slate-500">
            {isActive
              ? "This condition is still active."
              : "This condition has been resolved."}
          </p>

          {isAcknowledged ? (
            <span className="flex items-center gap-2 text-sm font-medium text-emerald-700">

              <CheckCheck className="size-4" />

              Acknowledged
            </span>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="gap-2"
              disabled={acknowledgeMutation.isPending}
              onClick={handleAcknowledge}
            >
              {acknowledgeMutation.isPending ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <CheckCheck className="size-4" />
              )}

              Acknowledge
            </Button>
          )}

        </div>

        {acknowledgeMutation.isError && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
          >
            Unable to acknowledge this alert.
            Please refresh and try again.
          </p>
        )}

      </CardContent>
    </Card>
  )
}