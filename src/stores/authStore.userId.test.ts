import { authApi } from '../services/api/auth.api';
import { apiClient } from '../services/api/base.api';
import { userService } from '../services/user.service';
import { initializeAuth, useAuthStore } from './authStore';

jest.mock('simpler-state', () => {
  const actual = jest.requireActual('simpler-state');
  return { ...actual, useEntity: (entity: { get: () => unknown }) => entity.get() };
});
jest.mock('../services/api/auth.api', () => ({
  authApi: {
    register: jest.fn(),
    logout: jest.fn(),
    migrateTokensToSecureStore: jest.fn(),
    getStoredUser: jest.fn().mockResolvedValue(null),
    getAccessToken: jest.fn().mockResolvedValue(null),
  },
}));
jest.mock('../services/user.service', () => ({
  userService: { setUserId: jest.fn(), clearUserId: jest.fn() },
}));
jest.mock('../services/cache/cache.service', () => ({ cacheService: {} }));
jest.mock('../services/history.service', () => ({ historyService: {} }));
jest.mock('../services/api/base.api', () => ({
  apiClient: {
    setAuthToken: jest.fn(),
    setAuthTokenChangeListener: jest.fn(),
    setOnRefreshFailure: jest.fn(),
  },
}));
jest.mock('./favoritesStore', () => ({ clearFavorites: jest.fn() }));
jest.mock('./premiumStore', () => ({
  hydratePremiumFromUser: jest.fn(),
  refreshPremiumFeatures: jest.fn(),
  resetPremiumState: jest.fn(),
}));
jest.mock('./listeningPreferencesStore', () => ({
  clearListeningPreferencesForSignedOutSession: jest.fn(),
}));

// The server refuses a favourite or playlist request whose user id is not the
// token's, so the stored id has to change whenever the account does.
beforeEach(() => jest.clearAllMocks());

test('creating an account replaces the stored user id', async () => {
  (authApi.register as jest.Mock).mockResolvedValue({ id: '812', token: 'token' });

  await useAuthStore().register({} as never);

  expect(userService.setUserId).toHaveBeenCalledWith('812');
});

test('signing out forgets the stored user id', async () => {
  await useAuthStore().logout();

  expect(userService.clearUserId).toHaveBeenCalledTimes(1);
});

test('a session the server ended forgets the stored user id', async () => {
  await initializeAuth();
  const onRefreshFailure = (apiClient.setOnRefreshFailure as jest.Mock).mock.calls[0][0];

  await onRefreshFailure();

  expect(userService.clearUserId).toHaveBeenCalledTimes(1);
});
