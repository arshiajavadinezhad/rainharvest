import { apiClient } from "@/api/client"

import type { Alert } from "@/types/alert.types"

export const alertsApi = {
  async getAlerts(): Promise<Alert[]> {
    // The API returns only active alerts unless asked otherwise. Fetching the
    // two lists separately keeps the result limit from hiding an old alert
    // that is still active behind newer resolved ones.
    const [active, resolved] = await Promise.all(
      ["active", "resolved"].map((status) =>
        apiClient.get<Alert[]>("/alerts", {
          params: { status },
        })
      )
    )

    // An alert resolved between the two requests is in both lists; keep the
    // resolved version.
    const byId = new Map(
      [...active.data, ...resolved.data].map(
        (alert) => [alert.id, alert]
      )
    )

    return [...byId.values()]
  },

  async acknowledgeAlert(
    alertId: string
  ): Promise<Alert> {
    const response = await apiClient.post<Alert>(
      `/alerts/${encodeURIComponent(alertId)}/ack`
    )

    return response.data
  },
}