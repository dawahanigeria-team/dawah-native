import type { QueuedDownload } from './downloadQueue.service';

/**
 * download_api.php allows each user 10 downloads an hour. Queueing a whole
 * album used to spend the allowance, then walk the rest of the queue: every
 * remaining item got its own 429 within seconds, was marked FAILED, and the
 * user had to re-queue each one. The queue should wait out the hour instead.
 */

class MockRateLimitedError extends Error {
  constructor(message: string, readonly retryAfterSeconds: number) {
    super(message);
  }
}

const mockCreateDownload = jest.fn();
const mockStartDownload = jest.fn().mockResolvedValue('completed');

jest.mock('expo-sqlite/kv-store', () => ({
  getItem: jest.fn(() => Promise.resolve(mockStoredQueue)),
  setItem: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    addEventListener: jest.fn(() => jest.fn()),
    fetch: jest.fn().mockResolvedValue({ isConnected: true, type: 'wifi' }),
  },
}));

jest.mock('../downloads.service', () => ({
  downloadsService: {
    ensureInitialized: jest.fn().mockResolvedValue(undefined),
    isDownloaded: jest.fn(() => false),
    createDownload: (...args: unknown[]) => (mockCreateDownload as any)(...args),
    startDownload: (...args: unknown[]) => (mockStartDownload as any)(...args),
  },
}));

jest.mock('../api/downloads.api', () => ({
  DownloadAuthRequiredError: class extends Error {},
  DownloadLimitReachedError: class extends Error {},
  DownloadRateLimitedError: MockRateLimitedError,
}));

jest.mock('../../stores/authStore', () => ({
  authStore: { get: () => ({ isAuthenticated: true }) },
  subscribeToAuthChange: () => jest.fn(),
}));

const mockCapture = jest.fn();
jest.mock('../config/sentry.config', () => ({
  addSentryBreadcrumb: jest.fn(),
  captureSentryException: (...args: unknown[]) => mockCapture(...args),
}));

jest.mock('@/utils/logger', () => ({
  logger: { debug: jest.fn(), error: jest.fn(), warn: jest.fn(), info: jest.fn() },
}));

const queued = (id: string, addedAt: number): QueuedDownload => ({
  id,
  episode: { id, title: `Lecture ${id}` } as never,
  status: 'queued' as QueuedDownload['status'],
  progress: 0,
  bytesDownloaded: 0,
  totalBytes: 0,
  speed: 0,
  addedAt,
  priority: 0,
});

const mockStoredQueue: string | null = JSON.stringify([queued('a', 1), queued('b', 2), queued('c', 3)]);

const settle = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

test('the hourly limit holds the queue until it resets, without failing or reporting anything', async () => {
  mockCreateDownload.mockRejectedValueOnce(
    new MockRateLimitedError('Download limit reached (max 10 downloads per hour). Please try again later.', 600),
  );
  mockCreateDownload.mockResolvedValue({ id: 'started' });

  const { downloadQueueService } = require('./downloadQueue.service');
  await settle();

  expect(mockCreateDownload).toHaveBeenCalledTimes(1);
  expect(downloadQueueService.getQueue().map((d: QueuedDownload) => [d.id, d.status])).toEqual([
    ['a', 'queued'],
    ['b', 'queued'],
    ['c', 'queued'],
  ]);
  expect(mockCapture).not.toHaveBeenCalled();

  await jest.advanceTimersByTimeAsync(599_000);
  await settle();
  expect(mockCreateDownload).toHaveBeenCalledTimes(1);

  await jest.advanceTimersByTimeAsync(1_000);
  await settle();
  expect(mockCreateDownload.mock.calls.length).toBeGreaterThan(1);
});
