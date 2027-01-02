import type * as NotificationsApi from './notifications.api'

const mockPost = jest.fn().mockResolvedValue({ success: true })

jest.mock('./base.api', () => ({
  apiClient: { post: (...args: unknown[]) => mockPost(...args) },
}))

const original = process.env.EXPO_PUBLIC_PUSH_REGISTER_URL

afterEach(() => {
  if (original === undefined) delete process.env.EXPO_PUBLIC_PUSH_REGISTER_URL
  else process.env.EXPO_PUBLIC_PUSH_REGISTER_URL = original
})

test('a phone registers for notifications when the bundle was built without env vars', async () => {
  delete process.env.EXPO_PUBLIC_PUSH_REGISTER_URL
  let api!: typeof NotificationsApi
  jest.isolateModules(() => {
    api = require('./notifications.api')
  })

  await api.registerPushToken({
    userId: '1',
    expoPushToken: 'ExponentPushToken[test]',
    platform: 'android',
  } as Parameters<typeof api.registerPushToken>[0])

  expect(mockPost).toHaveBeenCalledWith(
    'https://api.dawahnigeria.com/api/register_push_token.php',
    expect.objectContaining({ expoPushToken: 'ExponentPushToken[test]' }),
    expect.anything(),
  )
})
