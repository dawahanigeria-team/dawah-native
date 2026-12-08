import { apiClient } from './base.api';
import {
  downloadsApi,
  DownloadAuthRequiredError,
  DownloadLimitReachedError,
  DownloadRateLimitedError,
} from './downloads.api';

jest.mock('./base.api', () => ({
  apiClient: {
    post: jest.fn(),
  },
}));

jest.mock('../../stores/premiumStore', () => ({
  applyDownloadUsage: jest.fn(),
}));

const mockPost = apiClient.post as jest.Mock;

beforeEach(() => {
  mockPost.mockReset();
});

/**
 * download_api.php refuses anonymous callers so the media URLs are never
 * handed to someone we cannot attribute a download to. The client has to tell
 * that refusal apart from a network failure: the UI offers sign-in for one and
 * "try again" for the other, and only one of them belongs in Sentry.
 */
test('a 401 AUTH_REQUIRED becomes a sign-in error, not a generic failure', async () => {
  mockPost.mockRejectedValue({
    status: 401,
    data: { code: 'AUTH_REQUIRED', message: 'An access token is required to download. Please sign in.' },
  });

  await expect(downloadsApi.incrementDownloadCounter('1234')).rejects.toBeInstanceOf(
    DownloadAuthRequiredError,
  );
});

/**
 * TOKEN_EXPIRED only reaches this layer after base.api has already tried a
 * refresh and failed, so it means the same thing to the user.
 */
test('an unrecoverable TOKEN_EXPIRED lands on the same sign-in error', async () => {
  mockPost.mockRejectedValue({
    status: 401,
    data: { code: 'TOKEN_EXPIRED', message: 'Your access token has expired. Please sign in again to download.' },
  });

  await expect(downloadsApi.incrementDownloadCounter('1234')).rejects.toBeInstanceOf(
    DownloadAuthRequiredError,
  );
});

/** The pre-existing quota refusal must keep its own type. */
test('the monthly limit refusal is still distinct from the sign-in refusal', async () => {
  mockPost.mockRejectedValue({
    status: 403,
    data: { code: 'DOWNLOAD_LIMIT_REACHED', message: 'used all 5', download_count: 5, free_download_limit: 5 },
  });

  const failure = await downloadsApi
    .incrementDownloadCounter('1234')
    .catch((e: unknown) => e);

  expect(failure).toBeInstanceOf(DownloadLimitReachedError);
  expect(failure).not.toBeInstanceOf(DownloadAuthRequiredError);
});

/** A genuine transport failure must not be dressed up as a sign-in problem. */
test('a network failure is left alone', async () => {
  mockPost.mockRejectedValue(new Error('Network request failed'));

  const failure = await downloadsApi
    .incrementDownloadCounter('1234')
    .catch((e: unknown) => e);

  expect(failure).not.toBeInstanceOf(DownloadAuthRequiredError);
  expect(failure).not.toBeInstanceOf(DownloadLimitReachedError);
});

/**
 * A refresh that never got an answer - offline, timeout, storage failure - is
 * not proof the session ended. Telling the user to sign in loses their place
 * and, because the queue holds sign-in refusals, parks the download for
 * something that would have succeeded on retry.
 */
test('a TOKEN_EXPIRED whose refresh never completed is not a sign-in refusal', async () => {
  const error: any = {
    status: 401,
    data: { code: 'TOKEN_EXPIRED', message: 'Your access token has expired.' },
    refreshOutcome: 'unavailable',
  };
  mockPost.mockRejectedValue(error);

  const failure = await downloadsApi
    .incrementDownloadCounter('1234')
    .catch((e: unknown) => e);

  expect(failure).not.toBeInstanceOf(DownloadAuthRequiredError);
  expect(failure).toBe(error);
});

/** A refresh the server actually refused does end the session. */
test('a TOKEN_EXPIRED whose refresh was rejected still is one', async () => {
  mockPost.mockRejectedValue({
    status: 401,
    data: { code: 'TOKEN_EXPIRED', message: 'Your access token has expired.' },
    refreshOutcome: 'rejected',
  });

  await expect(downloadsApi.incrementDownloadCounter('1234')).rejects.toBeInstanceOf(
    DownloadAuthRequiredError,
  );
});

/**
 * download_api.php also caps each user at 10 downloads an hour, answered with
 * a 429 that carries no `code`, only `retry_after`. The queue needs that as its
 * own refusal so it can wait out the hour instead of failing every item.
 */
test('the hourly limit becomes a rate-limit refusal carrying the wait', async () => {
  mockPost.mockRejectedValue({
    status: 429,
    data: {
      status: 'error',
      message: 'Download limit reached (max 10 downloads per hour). Please try again later.',
      retry_after: 1712,
    },
  });

  const error = await downloadsApi.incrementDownloadCounter('1234').catch((e: unknown) => e);

  expect(error).toBeInstanceOf(DownloadRateLimitedError);
  expect((error as DownloadRateLimitedError).message).toBe(
    'Download limit reached (max 10 downloads per hour). Please try again later.',
  );
  expect((error as DownloadRateLimitedError).retryAfterSeconds).toBe(1712);
});
