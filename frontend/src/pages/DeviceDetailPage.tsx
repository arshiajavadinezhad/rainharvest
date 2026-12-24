
import { Link, useParams } from "react-router-dom"

import {
  ArrowLeft,
  RefreshCw,
  LoaderCircle,
  AlertCircle,
  Cpu,
  Wifi,
  WifiOff,
  Droplets,
  Sprout,
  FlaskConical,
  Waves,
  Thermometer,
  CloudRain,
  Gauge,
  GlassWater,
  Clock,
  MapPin,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

import { useDevice } from "@/hooks/useDevices"
import { useSiteName } from "@/hooks/useSiteName"

import SensorCard from "@/features/dashboard/components/SensorCard"
import DeviceCard from "@/features/devices/components/DeviceCard"

function formatValue(
  value: number | string | null | undefined,
  decimals = 1
): string {
  if (value === null || value === undefined) {
    return "—"
  }

  const numericValue = Number(value)

  return Number.isFinite(numericValue)
    ? numericValue.toFixed(decimals)
    : "—"
}

export default function DeviceDetailPage() {
  const { deviceId = "" } = useParams()

  const {
    data,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useDevice(deviceId)

  const device = data?.device
  const reading = data?.latestReading
  const siteName = useSiteName(device?.siteId)

  return (
    <div className="space-y-6">

      {/* Navigation */}
      <Button asChild variant="ghost" className="gap-2">
        <Link to="/devices">
          <ArrowLeft className="size-4" />
          Back to devices
        </Link>
      </Button>

      {/* Loading */}
      {isLoading && (
        <div className="flex min-h-60 flex-col items-center justify-center gap-3">
          <LoaderCircle className="size-8 animate-spin text-teal-600" />

          <p className="text-sm text-slate-500">
            Loading device details...
          </p>
        </div>
      )}

      {/* Error */}
      {!isLoading && (isError || !device) && (
        <div className="flex min-h-60 flex-col items-center justify-center gap-3 rounded-xl border border-red-200 bg-red-50 p-6">
          <AlertCircle className="size-8 text-red-500" />

          <h3 className="font-semibold text-red-700">
            Unable to load device
          </h3>

          <p className="text-center text-sm text-red-600">
            The device may be unavailable or inaccessible.
          </p>

          <Button
            variant="outline"
            onClick={() => void refetch()}
          >
            Try again
          </Button>
        </div>
      )}

      {!isLoading && !isError && device && (
        <>

          {/* Device Header */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-teal-100">
                <Cpu className="size-7 text-teal-700" />
              </div>

              <div className="min-w-0">
                <h1 className="wrap-break-word text-2xl font-bold text-slate-900 md:text-3xl">
                  {device.name}
                </h1>

                <p className="mt-1 break-all text-sm text-slate-500">
                  Device ID: {device.id}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span
                className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium ${
                  device.isOnline
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-red-100 text-red-700"
                }`}
              >
                {device.isOnline ? (
                  <Wifi className="size-4" />
                ) : (
                  <WifiOff className="size-4" />
                )}

                {device.isOnline ? "Online" : "Offline"}
              </span>

              <Button
                variant="outline"
                disabled={isFetching}
                onClick={() => void refetch()}
                className="gap-2"
              >
                <RefreshCw
                  className={`size-4 ${
                    isFetching ? "animate-spin" : ""
                  }`}
                />
                Refresh
              </Button>
            </div>
          </div>

          {/* Device Information */}
          <Card>
            <CardContent className="grid grid-cols-1 gap-5 p-5 sm:grid-cols-3">

              <div className="flex items-center gap-3">
                <Clock className="size-5 shrink-0 text-slate-400" />

                <div>
                  <p className="text-xs text-slate-500">
                    Last seen
                  </p>

                  <p className="text-sm font-medium">
                    {device.lastSeenAt
                      ? new Date(
                          device.lastSeenAt
                        ).toLocaleString()
                      : "Never"}
                  </p>
                </div>
              </div>

              <div className="flex min-w-0 items-center gap-3">
                <MapPin className="size-5 shrink-0 text-slate-400" />

                <div className="min-w-0">
                  <p className="text-xs text-slate-500">
                    Site assignment
                  </p>

                  <p
                    className="truncate text-sm font-medium"
                    title={siteName}
                  >
                    {siteName}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Wifi className="size-5 shrink-0 text-slate-400" />

                <div>
                  <p className="text-xs text-slate-500">
                    Signal strength
                  </p>

                  <p className="text-sm font-medium">
                    {reading
                      ? `${formatValue(reading.rssi, 0)} dBm`
                      : "—"}
                  </p>
                </div>
              </div>

            </CardContent>
          </Card>

          {/* Offline Warning */}
          {!device.isOnline && (
            <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <AlertCircle className="size-5 shrink-0 text-amber-600" />

              <p className="text-sm text-amber-800">
                This device is offline. Sensor values may
                represent the last recorded measurements.
              </p>
            </div>
          )}

          {/* Sensor Section */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Sensor Readings
                </h2>

                <p className="text-sm text-slate-500">
                  Latest environmental and water measurements
                </p>
              </div>

              {reading && (
                <div className="space-y-1 text-right">
                  <p className="text-xs text-slate-500">
                    Last reading:{" "}
                    {new Date(
                      reading.receivedAt
                    ).toLocaleString()}
                  </p>
                  {reading.isRecovered && (
                    <p className="text-xs font-medium text-amber-700">
                      Recovered from the device's offline buffer
                    </p>
                  )}
                </div>
              )}
            </div>

            {!reading ? (
              <Card>
                <CardContent className="flex min-h-40 flex-col items-center justify-center gap-2 p-6">
                  <Gauge className="size-8 text-slate-400" />

                  <p className="font-medium text-slate-700">
                    No sensor readings available
                  </p>

                  <p className="text-sm text-slate-500">
                    Waiting for device telemetry.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">

                <SensorCard
                  title="Tank Level"
                  value={formatValue(reading.levelPct)}
                  unit="%"
                  description={`Water height: ${formatValue(
                    reading.levelCm
                  )} cm`}
                  icon={Droplets}
                  iconColor="text-sky-600"
                  iconBg="bg-sky-100"
                  progress={Number(reading.levelPct)}
                  progressColor="bg-sky-500"
                />

                <SensorCard
                  title="Soil Moisture"
                  value={formatValue(reading.soilPct)}
                  unit="%"
                  description="Current soil moisture"
                  icon={Sprout}
                  iconColor="text-green-600"
                  iconBg="bg-green-100"
                  progress={Number(reading.soilPct)}
                  progressColor="bg-green-500"
                />

                <SensorCard
                  title="Water pH"
                  value={formatValue(reading.ph, 2)}
                  description="Water acidity level"
                  icon={FlaskConical}
                  iconColor="text-violet-600"
                  iconBg="bg-violet-100"
                />

                <SensorCard
                  title="Turbidity"
                  value={formatValue(reading.turbidityNtu)}
                  unit="NTU"
                  description="Water clarity measurement"
                  icon={Waves}
                  iconColor="text-amber-600"
                  iconBg="bg-amber-100"
                />

                <SensorCard
                  title="Water Temperature"
                  value={formatValue(reading.waterTempC)}
                  unit="°C"
                  description="Current water temperature"
                  icon={Thermometer}
                  iconColor="text-orange-600"
                  iconBg="bg-orange-100"
                />

                <SensorCard
                  title="Rain Status"
                  value={
                    reading.raining ? "Raining" : "No Rain"
                  }
                  description="Current rainfall detection"
                  icon={CloudRain}
                  iconColor="text-blue-600"
                  iconBg="bg-blue-100"
                />

                <SensorCard
                  title="Flow Rate"
                  value={formatValue(reading.flowLpm, 2)}
                  unit="L/min"
                  description="Current water flow"
                  icon={Gauge}
                  iconColor="text-cyan-600"
                  iconBg="bg-cyan-100"
                />

                <SensorCard
                  title="Total Water Used"
                  value={formatValue(reading.flowTotalL)}
                  unit="L"
                  description="Cumulative water usage"
                  icon={GlassWater}
                  iconColor="text-teal-600"
                  iconBg="bg-teal-100"
                />

              </div>
            )}
          </div>

          {/* Actuator Status */}
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Actuator Status
              </h2>

              <p className="text-sm text-slate-500">
                Current pump, valve and irrigation states
              </p>
            </div>

            <div className="max-w-xl">
              <DeviceCard
                device={device}
                showDetailsButton={false}
              />
            </div>
          </div>

        </>
      )}
    </div>
  )
}
