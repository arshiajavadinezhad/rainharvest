import { useState } from "react"

import {
  Sprout,
  Play,
  Square,
  Timer,
  LoaderCircle,
  AlertCircle,
  CheckCircle2,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

import {
  useCreateCommand,
  useCommands,
} from "@/hooks/useCommands"

import type { Device } from "@/types/device.types"
import type { DeviceSettings } from "@/types/settings.types"

interface ManualIrrigationProps {
  device: Device
  settings: DeviceSettings | undefined
  canControl: boolean
}

export default function ManualIrrigation({
  device,
  settings,
  canControl,
}: ManualIrrigationProps) {
  const [duration, setDuration] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const createCommand = useCreateCommand()

  const commandsQuery = useCommands(device.id)

  const hasPendingCommand =
    commandsQuery.data?.some(
      (command) =>
        command.status === "Sent" ||
        command.status === "Accepted"
    ) ?? false

  const durationValue =
    duration ?? String(settings?.irrigationDurationS ?? "")

  const seconds = Number(durationValue)
  const maxDuration = Number(settings?.pumpMaxS ?? 0)

  const validDuration =
    Number.isInteger(seconds) &&
    seconds >= 1 &&
    seconds <= maxDuration

  const actuators = device.actuators

  const isBusy = Boolean(
    actuators?.irrigating ||
    actuators?.pumpOn ||
    actuators?.valveOpen
  )

  const canStart =
    canControl &&
    device.isOnline &&
    Boolean(settings) &&
    Boolean(actuators) &&
    !isBusy &&
    validDuration &&
    commandsQuery.isSuccess &&
    !commandsQuery.isError &&
    !hasPendingCommand &&
    !createCommand.isPending

  const canStop =
    canControl &&
    device.isOnline &&
    !createCommand.isPending

  function startIrrigation() {
    if (!canStart) return

    createCommand.mutate(
      {
        deviceId: device.id,
        data: {
          action: "irrigate",
          durationS: seconds,
        },
      },
      {
        onSuccess: () => setConfirmOpen(false),
      }
    )
  }

  function stopIrrigation() {
    if (!canStop) return

    createCommand.mutate({
      deviceId: device.id,
      data: {
        action: "stop",
      },
    })
  }

  return (
    <Card>
      <CardContent className="space-y-5 p-5">

        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-xl bg-teal-50">
            <Sprout className="size-5 text-teal-600" />
          </div>

          <div>
            <h2 className="font-semibold text-slate-900">
              Manual Irrigation
            </h2>

            <p className="text-xs text-slate-500">
              Start or stop irrigation operations
            </p>
          </div>
        </div>

        {!canControl && (
          <div className="rounded-lg bg-slate-100 p-3 text-sm text-slate-600">
            Manual controls are currently unavailable
            for this account.
          </div>
        )}

        {!device.isOnline && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            Device is offline. Commands are unavailable.
          </div>
        )}

        {device.isOnline && !actuators && (
          <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-700">
            Current actuator state is unavailable.
          </div>
        )}

        {isBusy && device.isOnline && (
          <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-700">
            An actuator is active. Stop the current
            operation before starting another.
          </div>
        )}

        {hasPendingCommand && (
          <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-700">
            <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin" />

            <p>
              A command is awaiting its final result.
              Please check the command history.
            </p>
          </div>
        )}

        {commandsQuery.isLoading && (
          <div className="flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
            <LoaderCircle className="size-4 animate-spin" />

            Checking command status...
          </div>
        )}

        {commandsQuery.isError && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />

            <div className="flex-1 space-y-2">
              <p>
                Unable to verify command status.
                Starting irrigation is temporarily disabled.
              </p>

              <Button
                variant="outline"
                size="sm"
                disabled={commandsQuery.isFetching}
                onClick={() => commandsQuery.refetch()}
              >
                Try again
              </Button>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="irrigation-duration">
            Irrigation Duration (seconds)
          </Label>

          <div className="relative">
            <Timer className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />

            <Input
              id="irrigation-duration"
              type="number"
              min={1}
              max={maxDuration || undefined}
              step={1}
              value={durationValue}
              onChange={(event) =>
                setDuration(event.target.value)
              }
              className="pl-9"
              disabled={
                !settings ||
                !canControl ||
                createCommand.isPending
              }
            />
          </div>

          <p className="text-xs text-slate-500">
            {settings
              ? `Maximum configured duration: ${maxDuration} seconds`
              : "Device settings unavailable"}
          </p>

          {settings && !validDuration && (
            <p className="text-xs text-red-600">
              Enter a whole number between 1 and{" "}
              {maxDuration}.
            </p>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2">
          {[30, 60, 120].map((value) => (
            <Button
              key={value}
              variant={
                seconds === value ? "default" : "outline"
              }
              disabled={
                !canControl ||
                !settings ||
                value > maxDuration ||
                createCommand.isPending
              }
              onClick={() => setDuration(String(value))}
            >
              {value}s
            </Button>
          ))}
        </div>

        <div className="space-y-3">
          <Button
            className="w-full gap-2 bg-teal-600 text-white hover:bg-teal-700"
            disabled={!canStart}
            onClick={() => {
              createCommand.reset()
              setConfirmOpen(true)
            }}
          >
            <Play className="size-4" />
            Start Irrigation
          </Button>

          <Button
            variant="outline"
            className="w-full gap-2 border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
            disabled={!canStop}
            onClick={stopIrrigation}
          >
            <Square className="size-4" />
            Stop Irrigation
          </Button>
        </div>

        {createCommand.isPending && (
          <div className="flex items-center gap-2 rounded-lg bg-blue-50 p-3 text-sm text-blue-700">
            <LoaderCircle className="size-4 animate-spin" />
            Sending command...
          </div>
        )}

        {createCommand.isSuccess && (
          <div className="flex items-start gap-2 rounded-lg bg-blue-50 p-3 text-sm text-blue-700">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" />

            <p>
              Command request submitted. Check command
              history and actuator status for the result.
            </p>
          </div>
        )}

        {createCommand.isError && (
          <div className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />

            <p>
              Unable to confirm command submission.
              Check command history before retrying.
            </p>
          </div>
        )}

        <Dialog
          open={confirmOpen}
          onOpenChange={(value) => {
            if (!createCommand.isPending) {
              setConfirmOpen(value)
            }
          }}
        >
          <DialogContent className="sm:max-w-md">

            <DialogHeader>
              <DialogTitle>
                Start irrigation?
              </DialogTitle>

              <DialogDescription>
                Send an irrigation command to {device.name}{" "}
                for {seconds} seconds.
              </DialogDescription>
            </DialogHeader>

            <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              The device will open the valve and activate
              the pump only if its safety checks allow it.
            </div>

            {hasPendingCommand && (
              <p className="text-sm text-blue-600">
                Another command is awaiting its result.
                Please wait before starting irrigation.
              </p>
            )}

            {createCommand.isError && (
              <p role="alert" className="text-sm text-red-600">
                Submission could not be confirmed.
                Close this dialog and check command history.
              </p>
            )}

            <DialogFooter>
              <Button
                variant="outline"
                disabled={createCommand.isPending}
                onClick={() => setConfirmOpen(false)}
              >
                Cancel
              </Button>

              <Button
                className="bg-teal-600 text-white hover:bg-teal-700"
                disabled={
                  !canStart || createCommand.isError
                }
                onClick={startIrrigation}
              >
                {createCommand.isPending && (
                  <LoaderCircle className="mr-2 size-4 animate-spin" />
                )}

                Confirm Start
              </Button>
            </DialogFooter>

          </DialogContent>
        </Dialog>

      </CardContent>
    </Card>
  )
}