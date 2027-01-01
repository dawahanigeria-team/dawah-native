import TrackPlayer from '../services/expoTrackPlayerCompat'
import { getPlaybackRequestId, playerStore, resolveEpisodeArtistName, setAudioControls, usePlayerActions } from './playerStore'
import { downloadsService } from '../services/downloads.service'
import { historyService } from '../services/history.service'
import { ensureTrackPlayerReady } from '../services/trackPlayerReady.service'
import AsyncStorage from 'expo-sqlite/kv-store'
import NetInfo from '@react-native-community/netinfo'
import { captureSentryException } from '../services/config/sentry.config'
import { logger } from '../utils/logger'

jest.mock('../services/expoTrackPlayerCompat', () => ({
  State: {
    None: 'none',
    Ready: 'ready',
    Playing: 'playing',
    Paused: 'paused',
    Stopped: 'stopped',
    Loading: 'loading',
    Buffering: 'buffering',
    Error: 'error',
    Ended: 'ended',
  },
  RepeatMode: {
    Off: 0,
    Track: 1,
    Queue: 2,
  },
  reset: jest.fn(),
  add: jest.fn(),
  skip: jest.fn(),
  seekTo: jest.fn(),
  play: jest.fn(),
  stop: jest.fn(),
  remove: jest.fn(),
  setPlaylistKey: jest.fn(),
  setRepeatMode: jest.fn(),
  getActiveTrackIndex: jest.fn().mockResolvedValue(0),
  getQueue: jest.fn().mockResolvedValue([]),
  getPlaybackState: jest.fn(),
  getProgress: jest.fn(),
  skipToNext: jest.fn(),
  skipToPrevious: jest.fn(),
}))

jest.mock('../services/downloads.service', () => ({
  downloadsService: {
    getPlaybackUri: jest.fn(),
    isDownloaded: jest.fn(),
  },
}))

jest.mock('../services/history.service', () => ({
  historyService: {
    addToHistory: jest.fn(),
  },
}))

jest.mock('../services/trackPlayerReady.service', () => ({
  ensureTrackPlayerReady: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('../services/config/sentry.config', () => ({
  addSentryBreadcrumb: jest.fn(),
  captureSentryException: jest.fn(),
}))

jest.mock('@react-native-community/netinfo', () => ({
  fetch: jest.fn(),
}))

jest.mock('../utils/logger', () => ({
  logger: {
    debug: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
  },
}))

jest.mock('expo-sqlite/kv-store', () => ({
  setItem: jest.fn(),
  getItem: jest.fn(),
  removeItem: jest.fn(),
}))

const mockGetPlaybackUri = downloadsService.getPlaybackUri as jest.Mock
const mockIsDownloaded = downloadsService.isDownloaded as jest.Mock
const mockAddToHistory = historyService.addToHistory as jest.Mock
const mockEnsureReady = ensureTrackPlayerReady as jest.Mock
const mockGetPlaybackState = TrackPlayer.getPlaybackState as jest.Mock
const mockGetProgress = TrackPlayer.getProgress as jest.Mock
const mockSetItem = AsyncStorage.setItem as jest.Mock
const mockFetchNetInfo = NetInfo.fetch as jest.Mock
const mockFetch = jest.fn()
const mockCaptureSentryException = captureSentryException as jest.Mock
const mockLoggerError = logger.error as jest.Mock
const mockLoggerWarn = logger.warn as jest.Mock

afterEach(() => {
  jest.useRealTimers()
})

beforeEach(() => {
  playerStore.set({
    currentEpisode: null,
    isPlaying: false,
    progress: 0,
    duration: 0,
    isExpanded: false,
    isLoading: false,
    playbackSpeed: 1,
    volume: 1,
    isDownloaded: false,
    isDownloading: false,
    downloadProgress: 0,
    errorMessage: null,
    queue: [],
    originalQueue: [],
    currentQueueIndex: -1,
    isShuffled: false,
    repeatMode: 'off',
    sleepTimerEndsAt: null,
    sleepTimerEndOfTrack: false,
  })

  setAudioControls({
    loadAudio: jest.fn(),
    play: jest.fn(),
    pause: jest.fn(),
    togglePlayPause: jest.fn(),
    seekTo: jest.fn(),
    seekForward: jest.fn(),
    seekBackward: jest.fn(),
    setPlaybackRate: jest.fn(),
    setVolume: jest.fn(),
    stop: jest.fn(),
    unload: jest.fn(),
    setLockScreenInfo: jest.fn(),
    status: {
      isLoaded: true,
      isPlaying: false,
      isPaused: false,
      isBuffering: false,
      currentTime: 0,
      duration: 0,
      volume: 1,
      muted: false,
      playbackRate: 1,
    },
    isReady: true,
    player: TrackPlayer,
  })

  mockGetPlaybackUri.mockReset()
  mockIsDownloaded.mockReset()
  mockAddToHistory.mockReset()
  mockEnsureReady.mockReset()
  mockEnsureReady.mockResolvedValue(undefined)
  ;(TrackPlayer.reset as jest.Mock).mockReset()
  ;(TrackPlayer.add as jest.Mock).mockReset()
  ;(TrackPlayer.skip as jest.Mock).mockReset()
  ;(TrackPlayer.seekTo as jest.Mock).mockReset()
  ;(TrackPlayer.play as jest.Mock).mockReset()
  ;(TrackPlayer.getActiveTrackIndex as jest.Mock).mockReset().mockResolvedValue(0)
  ;(TrackPlayer.getQueue as jest.Mock).mockReset().mockResolvedValue([])
  mockSetItem.mockReset()
  mockGetPlaybackState.mockReset()
  mockGetProgress.mockReset()
  mockGetPlaybackState.mockResolvedValue({ state: 'playing' })
  mockGetProgress.mockResolvedValue({ position: 1, duration: 120, buffered: 1 })
  mockFetchNetInfo.mockReset()
  mockFetchNetInfo.mockResolvedValue({ isConnected: true, isInternetReachable: true })
  mockFetch.mockReset()
  mockFetch.mockResolvedValue({ status: 206 })
  globalThis.fetch = mockFetch
  mockCaptureSentryException.mockClear()
  mockLoggerError.mockClear()
  mockLoggerWarn.mockClear()
})

test('playEpisode builds queue and uses TrackPlayer', async () => {
  const episode = {
    id: '1',
    title: 'Lecture 1',
    audioUrl: 'https://example.com/audio.mp3',
    lecturerName: 'Ustadh',
    coverUrl: 'cover.png',
    durationSec: 120,
    seriesId: '',
    plays: 0,
    liked: false,
    language: 'Unknown',
    downloads: 0,
    createdAt: new Date().toISOString(),
  }

  mockGetPlaybackUri.mockReturnValue('file:///audio.mp3')
  mockIsDownloaded.mockReturnValue(false)
  mockAddToHistory.mockResolvedValue(undefined)

  const actions = usePlayerActions()
  await actions.playEpisode(episode)

  expect(mockEnsureReady).toHaveBeenCalledTimes(1)
  expect(TrackPlayer.reset).toHaveBeenCalledTimes(1)
  expect(TrackPlayer.add).toHaveBeenCalledTimes(1)
  expect(TrackPlayer.play).toHaveBeenCalledTimes(1)
})

test('playEpisode seeks to the saved position before playback starts', async () => {
  const episode = {
    id: 'resume-1',
    title: 'Lecture to resume',
    audioUrl: 'https://example.com/audio.mp3',
    lecturerName: 'Ustadh',
    coverUrl: 'cover.png',
    durationSec: 3600,
    seriesId: '',
    plays: 0,
    liked: false,
    language: 'Unknown',
    downloads: 0,
    createdAt: new Date().toISOString(),
  }

  mockGetPlaybackUri.mockReturnValue('file:///audio.mp3')
  mockIsDownloaded.mockReturnValue(false)
  mockAddToHistory.mockResolvedValue(undefined)

  await usePlayerActions().playEpisode(episode, { startAt: 1200 })

  const seek = (TrackPlayer.seekTo as jest.Mock).mock.invocationCallOrder[0]
  const play = (TrackPlayer.play as jest.Mock).mock.invocationCallOrder[0]
  expect(TrackPlayer.seekTo).toHaveBeenCalledWith(1200)
  expect(seek).toBeLessThan(play)
  expect(mockAddToHistory).toHaveBeenCalledWith(episode, 1200)
})

test('skipToQueueIndex jumps to the chosen lecture', async () => {
  const lecture = (id: string) => ({
    id,
    title: `Lecture ${id}`,
    audioUrl: `https://example.com/${id}.mp3`,
    lecturerName: 'Ustadh',
    coverUrl: '',
    durationSec: 600,
    seriesId: '',
    plays: 0,
    liked: false,
    language: 'Unknown',
    downloads: 0,
    createdAt: new Date().toISOString(),
  })
  const queue = [lecture('a'), lecture('b'), lecture('c')]
  playerStore.set({ ...playerStore.get(), queue, currentQueueIndex: 0, currentEpisode: queue[0] })
  ;(TrackPlayer.getQueue as jest.Mock).mockResolvedValue([{}, {}, {}])

  await usePlayerActions().skipToQueueIndex(2)

  expect(TrackPlayer.skip).toHaveBeenCalledWith(2)
  expect(TrackPlayer.play).toHaveBeenCalled()
  expect(playerStore.get().currentEpisode?.id).toBe('c')
  expect(playerStore.get().currentQueueIndex).toBe(2)
})

test('activates and seeks a restored queue only when the user resumes it', async () => {
  const episode = {
    id: 'restored-1',
    title: 'Restored lecture',
    audioUrl: 'https://example.com/restored.mp3',
    lecturerName: 'Scholar',
    coverUrl: 'cover.png',
    durationSec: 120,
    seriesId: '',
    plays: 0,
    liked: false,
    language: 'Hausa',
    downloads: 0,
    createdAt: new Date().toISOString(),
  }
  playerStore.set({
    ...playerStore.get(),
    queue: [episode],
    currentQueueIndex: 0,
    currentEpisode: episode,
    progress: 42,
  })
  ;(TrackPlayer.getActiveTrackIndex as jest.Mock).mockResolvedValue(null)

  await usePlayerActions().togglePlayPause()

  expect(TrackPlayer.skip).toHaveBeenCalledWith(0)
  expect(TrackPlayer.seekTo).toHaveBeenCalledWith(42)
  expect(TrackPlayer.play).toHaveBeenCalledTimes(1)
})

test('playEpisode retries playback when startup stalls before timing out', async () => {
  jest.useFakeTimers()

  const episode = {
    id: 'retry-1',
    title: 'Lecture Retry',
    audioUrl: 'https://example.com/audio.mp3',
    lecturerName: 'Ustadh',
    coverUrl: 'cover.png',
    durationSec: 120,
    seriesId: '',
    plays: 0,
    liked: false,
    language: 'Unknown',
    downloads: 0,
    createdAt: new Date().toISOString(),
  }

  let playAttempts = 0

  mockGetPlaybackUri.mockReturnValue('file:///audio.mp3')
  mockIsDownloaded.mockReturnValue(false)
  mockAddToHistory.mockResolvedValue(undefined)
  ;(TrackPlayer.play as jest.Mock).mockImplementation(async () => {
    playAttempts += 1
  })
  mockGetPlaybackState.mockImplementation(async () => ({
    state: playAttempts >= 2 ? 'playing' : 'paused',
  }))
  mockGetProgress.mockResolvedValue({ position: 0, duration: 120, buffered: 0 })

  const actions = usePlayerActions()
  const playPromise = actions.playEpisode(episode)

  await jest.advanceTimersByTimeAsync(4000)
  await playPromise

  expect(TrackPlayer.play).toHaveBeenCalledTimes(2)
  expect(playerStore.get().isPlaying).toBe(true)
  expect(playerStore.get().errorMessage).toBeNull()
})

test('playEpisode allows extra startup time while remote audio is still buffering', async () => {
  jest.useFakeTimers()
  jest.setSystemTime(0)

  const episode = {
    id: 'buffering-1',
    title: 'Lecture Buffering',
    audioUrl: 'https://example.com/audio.mp3',
    lecturerName: 'Ustadh',
    coverUrl: 'cover.png',
    durationSec: 120,
    seriesId: '',
    plays: 0,
    liked: false,
    language: 'Unknown',
    downloads: 0,
    createdAt: new Date().toISOString(),
  }

  mockGetPlaybackUri.mockReturnValue('https://example.com/audio.mp3')
  mockIsDownloaded.mockReturnValue(false)
  mockAddToHistory.mockResolvedValue(undefined)
  mockGetPlaybackState.mockImplementation(async () => ({
    state: Date.now() >= 25000 ? 'playing' : 'buffering',
  }))
  mockGetProgress.mockResolvedValue({ position: 0, duration: 120, buffered: 0 })

  const actions = usePlayerActions()
  const playPromise = actions.playEpisode(episode)

  await jest.advanceTimersByTimeAsync(26000)
  await playPromise

  expect(mockFetchNetInfo).toHaveBeenCalled()
  expect(playerStore.get().isPlaying).toBe(true)
  expect(playerStore.get().errorMessage).toBeNull()
})

test('playEpisode fails before player setup when remote audio returns 404', async () => {
  const episode = {
    id: 'missing-1',
    title: 'Missing Lecture',
    audioUrl: 'https://example.com/missing [Q4].mp3',
    lecturerName: 'Ustadh',
    coverUrl: 'cover.png',
    durationSec: 120,
    seriesId: '',
    plays: 0,
    liked: false,
    language: 'Unknown',
    downloads: 0,
    createdAt: new Date().toISOString(),
  }

  mockGetPlaybackUri.mockReturnValue(episode.audioUrl)
  mockIsDownloaded.mockReturnValue(false)
  mockFetch.mockResolvedValue({ status: 404 })

  const actions = usePlayerActions()
  await actions.playEpisode(episode)

  expect(mockFetch).toHaveBeenCalledWith(
    'https://example.com/missing%20%5BQ4%5D.mp3',
    expect.objectContaining({
      method: 'GET',
      headers: { Range: 'bytes=0-0' },
    })
  )
  expect(TrackPlayer.reset).not.toHaveBeenCalled()
  expect(TrackPlayer.add).not.toHaveBeenCalled()
  expect(TrackPlayer.play).not.toHaveBeenCalled()
  expect(playerStore.get().isPlaying).toBe(false)
  expect(playerStore.get().isLoading).toBe(false)
  expect(playerStore.get().errorMessage).toBe('This audio file is currently unavailable. Please try another lecture.')
  expect(mockLoggerWarn).toHaveBeenCalledWith(
    'PlayerStore: Audio source unavailable',
    expect.objectContaining({
      episodeId: episode.id,
      title: episode.title,
      audioUrl: episode.audioUrl,
    })
  )
  expect(mockLoggerError).not.toHaveBeenCalledWith(
    '❌ PlayerStore: Failed to play episode',
    expect.any(Error),
    expect.any(Object)
  )
  expect(mockCaptureSentryException).not.toHaveBeenCalled()
})

const buildEpisode = (id: string, audioUrl = 'https://example.com/audio.mp3') => ({
  id,
  title: `Lecture ${id}`,
  audioUrl,
  lecturerName: 'Ustadh',
  coverUrl: 'cover.png',
  durationSec: 120,
  seriesId: '',
  plays: 0,
  liked: false,
  language: 'Unknown',
  downloads: 0,
  createdAt: new Date().toISOString(),
})

test('playEpisode does not file a slow start in Sentry', async () => {
  jest.useFakeTimers()
  const episode = buildEpisode('slow-1')

  mockGetPlaybackUri.mockReturnValue(episode.audioUrl)
  mockIsDownloaded.mockReturnValue(false)
  mockGetPlaybackState.mockResolvedValue({ state: 'paused' })
  mockGetProgress.mockResolvedValue({ position: 0, duration: 120, buffered: 0 })

  const playPromise = usePlayerActions().playEpisode(episode)
  await jest.advanceTimersByTimeAsync(21000)
  await playPromise

  expect(playerStore.get().errorMessage).toBe(
    'Audio is taking longer than usual to load. Please try again.',
  )
  expect(mockLoggerError).not.toHaveBeenCalled()
  expect(mockCaptureSentryException).not.toHaveBeenCalled()
})

test('playQueue reports an unavailable first track to the listener, not to Sentry', async () => {
  const episodes = [buildEpisode('queue-1'), buildEpisode('queue-2')]

  mockGetPlaybackUri.mockImplementation((_id: string, url: string) => url)
  mockIsDownloaded.mockReturnValue(false)
  mockFetch.mockResolvedValue({ status: 404 })

  await usePlayerActions().playQueue(episodes, 0, false)

  expect(TrackPlayer.play).not.toHaveBeenCalled()
  expect(playerStore.get().errorMessage).toBe(
    'This audio file is currently unavailable. Please try another lecture.',
  )
  expect(mockLoggerError).not.toHaveBeenCalled()
  expect(mockCaptureSentryException).not.toHaveBeenCalled()
})

test('playQueue still reports an unexpected failure', async () => {
  const episodes = [buildEpisode('queue-3')]

  mockGetPlaybackUri.mockImplementation((_id: string, url: string) => url)
  mockIsDownloaded.mockReturnValue(false)
  mockEnsureReady.mockRejectedValue(new Error('player setup exploded'))

  await usePlayerActions().playQueue(episodes, 0, false)

  // logger.error is what files it; a second direct capture would double the count.
  expect(mockLoggerError).toHaveBeenCalledTimes(1)
  expect(mockLoggerError).toHaveBeenCalledWith(
    'Failed to play queue',
    expect.objectContaining({ message: 'player setup exploded' }),
    expect.objectContaining({ action: 'playQueue' }),
  )
  expect(mockCaptureSentryException).not.toHaveBeenCalled()
  expect(playerStore.get().errorMessage).toBe('Failed to play audio. Please try again.')
})

test('playQueue does not file a source failure AudioProvider already reported', async () => {
  mockGetPlaybackUri.mockImplementation((_id: string, url: string) => url)
  mockIsDownloaded.mockReturnValue(false)
  mockGetPlaybackState.mockResolvedValue({ state: 'error' })
  mockGetProgress.mockResolvedValue({ position: 0, duration: 0, buffered: 0 })

  await usePlayerActions().playQueue([buildEpisode('queue-4')], 0, false)

  expect(mockLoggerError).not.toHaveBeenCalled()
  expect(mockCaptureSentryException).not.toHaveBeenCalled()
  expect(playerStore.get().errorMessage).toBe('Failed to play audio. Please try again.')
})

test('play after a failure resumes the lecture where it stopped and keeps the queue', async () => {
  const episodes = [buildEpisode('q-1'), buildEpisode('q-2'), buildEpisode('q-3')]
  mockGetPlaybackUri.mockImplementation((_id: string, url: string) => url)
  mockIsDownloaded.mockReturnValue(false)
  mockGetPlaybackState.mockResolvedValue({ state: 'playing' })
  mockGetProgress.mockResolvedValue({ position: 754, duration: 1800, buffered: 0 })
  playerStore.set({
    ...playerStore.get(),
    queue: episodes,
    originalQueue: [episodes[2], episodes[0], episodes[1]],
    isShuffled: true,
    currentQueueIndex: 1,
    currentEpisode: episodes[1],
    progress: 754,
    errorMessage: 'This audio could not be loaded. Please try again.',
  })

  await usePlayerActions().togglePlayPause()

  expect(TrackPlayer.skip).toHaveBeenCalledWith(1)
  expect(TrackPlayer.seekTo).toHaveBeenCalledWith(754)
  const state = playerStore.get()
  expect(state.queue.map((item) => item.id)).toEqual(['q-1', 'q-2', 'q-3'])
  expect(state.originalQueue.map((item) => item.id)).toEqual(['q-3', 'q-1', 'q-2'])
  expect(state).toMatchObject({
    currentQueueIndex: 1,
    isShuffled: true,
    isPlaying: true,
    isLoading: false,
    errorMessage: null,
  })
})

test('playEpisode preserves pre-encoded reserved characters in remote audio URL checks', async () => {
  const episode = {
    id: 'encoded-1',
    title: 'Encoded Lecture',
    audioUrl: 'https://media.example.com/Fiqhul%20Fil%20Islam%20Q%26A/audio file.mp3',
    lecturerName: 'Ustadh',
    coverUrl: 'cover.png',
    durationSec: 120,
    seriesId: '',
    plays: 0,
    liked: false,
    language: 'Unknown',
    downloads: 0,
    createdAt: new Date().toISOString(),
  }

  mockGetPlaybackUri.mockReturnValue(episode.audioUrl)
  mockIsDownloaded.mockReturnValue(false)
  mockAddToHistory.mockResolvedValue(undefined)
  mockFetch.mockResolvedValue({ status: 206 })

  const actions = usePlayerActions()
  await actions.playEpisode(episode)

  expect(mockFetch).toHaveBeenCalledWith(
    'https://media.example.com/Fiqhul%20Fil%20Islam%20Q%26A/audio%20file.mp3',
    expect.objectContaining({
      method: 'GET',
      headers: { Range: 'bytes=0-0' },
    })
  )
  expect(TrackPlayer.reset).toHaveBeenCalledTimes(1)
  expect(TrackPlayer.add).toHaveBeenCalledTimes(1)
  expect(TrackPlayer.play).toHaveBeenCalledTimes(1)
  expect(playerStore.get().errorMessage).toBeNull()
})

test('setRepeatMode does not persist originalQueue payloads to AsyncStorage', async () => {
  const queueEpisode = {
    id: 'queue-1',
    title: 'Lecture One',
    audioUrl: 'https://example.com/audio.mp3',
    lecturerName: 'Ustadh',
    coverUrl: 'cover.png',
    durationSec: 120,
    seriesId: '',
    plays: 0,
    liked: false,
    language: 'Unknown',
    downloads: 0,
    createdAt: new Date().toISOString(),
  }

  playerStore.set({
    ...playerStore.get(),
    currentEpisode: queueEpisode,
    queue: [queueEpisode],
    originalQueue: [queueEpisode],
    currentQueueIndex: 0,
  })

  usePlayerActions().setRepeatMode('all')
  await Promise.resolve()

  expect(mockSetItem).toHaveBeenCalled()
  const persistedState = JSON.parse(mockSetItem.mock.calls.at(-1)?.[1] as string)
  expect(persistedState.queue).toEqual([])
  expect(persistedState.originalQueue).toEqual([])
})

test('resolveEpisodeArtistName prefers lecturer name then reciter fields', () => {
  expect(
    resolveEpisodeArtistName({
      id: '1',
      title: 'Lecture',
      audioUrl: 'https://example.com/audio.mp3',
      lecturerName: 'Shaykh Lecturer',
      coverUrl: 'cover.png',
      durationSec: 120,
      seriesId: '',
      plays: 0,
      liked: false,
      language: 'Unknown',
      downloads: 0,
      createdAt: new Date().toISOString(),
    })
  ).toBe('Shaykh Lecturer')

  expect(
    resolveEpisodeArtistName({
      id: '2',
      title: 'Recitation',
      audioUrl: 'https://example.com/audio.mp3',
      coverUrl: 'cover.png',
      durationSec: 120,
      seriesId: '',
      plays: 0,
      liked: false,
      language: 'Unknown',
      downloads: 0,
      createdAt: new Date().toISOString(),
      reciter: { name: 'Qari Reciter' },
    } as any)
  ).toBe('Qari Reciter')

  expect(
    resolveEpisodeArtistName({
      id: '3',
      title: 'Recitation',
      audioUrl: 'https://example.com/audio.mp3',
      lecturerName: 'DawahNigeria',
      coverUrl: 'cover.png',
      durationSec: 120,
      seriesId: '',
      plays: 0,
      liked: false,
      language: 'Unknown',
      downloads: 0,
      createdAt: new Date().toISOString(),
      reciter_name: 'Shaykh Fallback',
    } as any)
  ).toBe('Shaykh Fallback')

  expect(
    resolveEpisodeArtistName({
      id: '4',
      title: 'Lecture',
      audioUrl: 'https://example.com/audio.mp3',
      lecturerName: 'Ustadh Lecture',
      coverUrl: 'cover.png',
      durationSec: 120,
      seriesId: '',
      plays: 0,
      liked: false,
      language: 'Unknown',
      downloads: 0,
      createdAt: new Date().toISOString(),
      reciter_name: 'Qari Should Not Win',
      isReciter: false,
    } as any)
  ).toBe('Ustadh Lecture')

  expect(
    resolveEpisodeArtistName({
      id: '5',
      title: 'Quran Recitation',
      audioUrl: 'https://example.com/audio.mp3',
      lecturerName: 'Ustadh Lecture',
      coverUrl: 'cover.png',
      durationSec: 120,
      seriesId: '',
      plays: 0,
      liked: false,
      language: 'Unknown',
      downloads: 0,
      createdAt: new Date().toISOString(),
      reciter_name: 'Qari Preferred',
      isReciter: true,
    } as any)
  ).toBe('Qari Preferred')
})

test('unshuffling keeps currentQueueIndex within the filtered TrackPlayer queue', async () => {
  const makeEpisode = (id: string, audioUrl: string) => ({
    id,
    title: `Lecture ${id}`,
    audioUrl,
    lecturerName: 'Ustadh',
    coverUrl: 'cover.png',
    durationSec: 120,
    seriesId: '',
    plays: 0,
    liked: false,
    language: 'Unknown',
    downloads: 0,
    createdAt: new Date().toISOString(),
  })

  // Two unplayable lectures ahead of the active one: TrackPlayer only ever receives
  // the third, so an index resolved against the unfiltered queue would be out of bounds.
  const broken1 = makeEpisode('1', '')
  const broken2 = makeEpisode('2', '')
  const playable = makeEpisode('3', 'https://example.com/audio.mp3')
  const originalQueue = [broken1, broken2, playable]

  mockGetPlaybackUri.mockReturnValue('https://example.com/audio.mp3')

  playerStore.set({
    ...playerStore.get(),
    queue: [playable, broken1, broken2],
    originalQueue,
    currentEpisode: playable,
    currentQueueIndex: 0,
    isShuffled: true,
  })

  await usePlayerActions().toggleShuffle()

  const addedTracks = (TrackPlayer.add as jest.Mock).mock.calls[0][0]
  const skippedIndex = (TrackPlayer.skip as jest.Mock).mock.calls[0][0]

  expect(skippedIndex).toBeLessThan(addedTracks.length)
  expect(addedTracks[skippedIndex].id).toBe('3')

  const state = playerStore.get()
  expect(state.queue).toHaveLength(addedTracks.length)
  expect(state.currentQueueIndex).toBe(skippedIndex)
  expect(state.currentEpisode?.id).toBe('3')
})

test('rebuilds the player queue when it was released while the store kept its index', async () => {
  // Reproduces DAWAH-NATIVE-30/31: an Android activity recreation unmounts
  // AudioProvider, which calls releasePlayer() and empties the compat queue.
  // playerStore is module-level, so it survives holding currentQueueIndex 77.
  const queue = Array.from({ length: 115 }, (_, i) => ({
    id: String(21708 + i),
    title: `Q${i}`,
    audioUrl: `https://example.com/${i}.mp3`,
    lecturerName: 'Qaari',
    coverUrl: 'cover.png',
    durationSec: 120,
    seriesId: '',
    plays: 0,
    liked: false,
    language: 'Arabic',
    downloads: 0,
    createdAt: new Date().toISOString(),
  }))

  mockGetPlaybackUri.mockImplementation((_id: string, url: string) => url)

  playerStore.set({
    ...playerStore.get(),
    queue,
    currentQueueIndex: 77,
    currentEpisode: queue[77],
    progress: 12,
  })

  // The player was released: its queue is empty and nothing is active.
  ;(TrackPlayer.getQueue as jest.Mock).mockResolvedValue([])
  ;(TrackPlayer.getActiveTrackIndex as jest.Mock).mockResolvedValue(null)

  await usePlayerActions().togglePlayPause()

  // The queue must be rebuilt before the skip, or skip(77) hits an empty queue.
  expect(TrackPlayer.add).toHaveBeenCalledTimes(1)
  const rebuilt = (TrackPlayer.add as jest.Mock).mock.calls[0][0]
  expect(rebuilt).toHaveLength(115)
  expect(rebuilt[77].id).toBe('21785')

  expect(TrackPlayer.skip).toHaveBeenCalledWith(77)
  expect(TrackPlayer.play).toHaveBeenCalledTimes(1)
})


test('closing before controls mount clears stale UI and invalidates pending playback', async () => {
  setAudioControls(null)
  playerStore.set({ ...playerStore.get(), isExpanded: true, isLoading: true })
  const requestId = getPlaybackRequestId()
  usePlayerActions().closePlayer()
  expect(playerStore.get()).toMatchObject({ currentEpisode: null, isExpanded: false, isLoading: false })
  expect(getPlaybackRequestId()).toBeGreaterThan(requestId)
  await Promise.resolve()
  expect(TrackPlayer.reset).toHaveBeenCalledTimes(1)
})

test('closing reports native reset failure without an unhandled rejection', async () => {
  const error = new Error('native reset failed')
  ;(TrackPlayer.reset as jest.Mock).mockRejectedValueOnce(error)
  usePlayerActions().closePlayer()
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(logger.error).toHaveBeenCalledWith('Failed to reset closed player', error)
  expect(playerStore.get().currentEpisode).toBeNull()
})

test.each(['playEpisode', 'togglePlayPause'] as const)('%s reloads the same episode after a source failure', async (action) => {
  const episode = {
    id: 'failed-source', title: 'Retry lecture', audioUrl: 'https://example.com/retry.mp3',
    durationSec: 120, seriesId: '', plays: 0, liked: false,
    coverUrl: 'cover.png', language: 'English', downloads: 0, createdAt: '2026-09-19',
  }
  playerStore.set({
    ...playerStore.get(), currentEpisode: episode, queue: [episode], currentQueueIndex: 0,
    isPlaying: false, errorMessage: 'This audio could not be loaded. Please try again.',
  })
  mockGetPlaybackUri.mockReturnValue(episode.audioUrl)
  mockIsDownloaded.mockReturnValue(false)
  const actions = usePlayerActions()
  if (action === 'playEpisode') await actions.playEpisode(episode)
  else await actions.togglePlayPause()
  expect(TrackPlayer.reset).toHaveBeenCalledTimes(1)
  expect(TrackPlayer.add).toHaveBeenCalledTimes(1)
  expect(TrackPlayer.skip).toHaveBeenCalledWith(0)
  expect(playerStore.get()).toMatchObject({ isPlaying: true, isLoading: false, errorMessage: null })
})
