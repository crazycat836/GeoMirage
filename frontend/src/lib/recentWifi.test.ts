// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { STORAGE_KEYS } from './storage-keys'
import { forgetWifi, forgetWifiByName, groupRecentWifi, loadRecentWifi, rememberWifi, RECENT_WIFI_MAX } from './recentWifi'

describe('recentWifi', () => {
  beforeEach(() => localStorage.clear())

  it('carries over the old single saved IP', () => {
    localStorage.setItem(STORAGE_KEYS.tunnelIp, '192.168.1.20')
    localStorage.setItem(STORAGE_KEYS.tunnelPort, '50000')
    expect(loadRecentWifi()).toEqual([{ ip: '192.168.1.20', port: 50000, name: '', network: '', lastUsed: 0 }])
  })

  it('keeps one entry per network for the same phone', () => {
    rememberWifi({ ip: '192.168.1.20', port: 49152, name: 'iPhone', network: '192.168.1.0/24' }, 1)
    rememberWifi({ ip: '10.0.0.5', port: 49152, name: 'iPhone', network: '10.0.0.0/24' }, 2)
    rememberWifi({ ip: '192.168.1.20', port: 49152, name: 'iPhone', network: '192.168.1.0/24' }, 3)
    const list = loadRecentWifi()
    expect(list.map((e) => e.ip)).toEqual(['192.168.1.20', '10.0.0.5'])
    const { current, others } = groupRecentWifi(list, '10.0.0.0/24')
    expect(current.map((e) => e.ip)).toEqual(['10.0.0.5'])
    expect(others.map((e) => e.ip)).toEqual(['192.168.1.20'])
  })

  it('caps the list and forgets entries', () => {
    for (let i = 0; i < RECENT_WIFI_MAX + 3; i++) {
      rememberWifi({ ip: `192.168.1.${i}`, port: 49152, name: i % 2 ? 'A' : 'B', network: 'n' }, i)
    }
    expect(loadRecentWifi()).toHaveLength(RECENT_WIFI_MAX)
    forgetWifi(`192.168.1.${RECENT_WIFI_MAX + 2}`, 'n')
    expect(loadRecentWifi()).toHaveLength(RECENT_WIFI_MAX - 1)
    forgetWifiByName('A')
    expect(loadRecentWifi().every((e) => e.name === 'B')).toBe(true)
  })
})
