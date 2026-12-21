/** System / host utility endpoints (`/api/system/*`). */
import { request } from './http'

export const openLogFolder = () => request<{ status: string; path: string }>('POST', '/api/system/open-log-folder')

/** Phone-control page served on the LAN (`/api/phone-control`). */
export interface PhoneControlInfo {
  enabled: boolean
  port: number
  /** `http://<lan-ip>:<port>/`, the default route's address first. */
  urls: string[]
  /** Only while enabled. */
  pin: string | null
  /** Seconds since a phone last opened the page; null when none has. */
  last_phone_seconds_ago: number | null
}

export const getPhoneControl = () => request<PhoneControlInfo>('GET', '/api/phone-control')
export const setPhoneControl = (enabled: boolean) =>
  request<PhoneControlInfo>('PUT', '/api/phone-control', { enabled })
export const rotatePhonePin = () => request<PhoneControlInfo>('POST', '/api/phone-control/rotate')
