export interface ActuatorState {
  pumpOn: boolean
  valveOpen: boolean
  irrigating: boolean
  reportedAt: string
}

export interface Device {
  id: string
  name: string
  siteId: string | null
  isOnline: boolean
  lastSeenAt: string | null
  createdAt: string
  actuators: ActuatorState | null
}

export interface Reading {
  receivedAt: string
  deviceTs: string | null
  levelPct: number | string
  levelCm: number | string
  turbidityNtu: number | string
  ph: number | string
  waterTempC: number | string | null
  raining: boolean
  soilPct: number | string
  flowLpm: number | string
  flowTotalL: number | string
  rssi: number | string
  isRecovered: boolean
}

export interface DeviceDetail {
  device: Device
  latestReading: Reading | null
}