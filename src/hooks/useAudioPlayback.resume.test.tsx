import React from 'react'
import TestRenderer, { act } from 'react-test-renderer'
import TrackPlayer from '../services/expoTrackPlayerCompat'
import { useAudioPlayback, type AudioPlaybackStatus } from './useAudioPlayback'

jest.mock('../services/trackPlayerReady.service', () => ({
  ensureTrackPlayerReady: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('expo-audio', () => {
  const player = {
    playing: false,
    currentTime: 0,
    duration: 0,
    play: jest.fn(),
    pause: jest.fn(),
    replace: jest.fn(),
    seekTo: jest.fn().mockResolvedValue(undefined),
    setActiveForLockScreen: jest.fn(),
    updateLockScreenMetadata: jest.fn(),
    clearLockScreenControls: jest.fn(),
    addListener: jest.fn(() => ({ remove: jest.fn() })),
    remove: jest.fn(),
  }
  return {
    createAudioPlayer: jest.fn(() => player),
    setAudioModeAsync: jest.fn().mockResolvedValue(undefined),
    AudioModule: {},
  }
})

test('a resumed lecture is never reported as loaded at 0', async () => {
  const statuses: AudioPlaybackStatus[] = []
  const onPlaybackStatusUpdate = (status: AudioPlaybackStatus) => {
    statuses.push(status)
  }
  const Probe = () => {
    useAudioPlayback({ onPlaybackStatusUpdate })
    return null
  }
  let tree!: TestRenderer.ReactTestRenderer
  await act(async () => {
    tree = TestRenderer.create(<Probe />)
  })
  await TrackPlayer.setupPlayer()
  await TrackPlayer.add(
    { id: 'long', url: 'https://example.com/long.mp3', title: 'Long' },
    { activate: false },
  )

  await act(async () => {
    await TrackPlayer.skip(0, 258)
  })

  await act(async () => tree.unmount())

  const loaded = statuses.filter((status) => status.isLoaded)
  expect(loaded.length).toBeGreaterThan(0)
  expect(loaded.map((status) => status.currentTime)).not.toContain(0)
})
