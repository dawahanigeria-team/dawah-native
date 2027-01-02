import { apiClient } from './base.api'
import { registerPushToken } from './notifications.api'

jest.mock('./base.api', () => ({
  apiClient: { post: jest.fn().mockResolvedValue({ success: true }) },
}))

test('a phone registers for notifications when the bundle was built without env vars', async () => {
  expect(process.env.EXPO_PUBLIC_PUSH_REGISTER_URL).toBeUndefined()

  await registerPushToken({
    userId: '1',
    expoPushToken: 'ExponentPushToken[test]',
    platform: 'android',
  } as Parameters<typeof registerPushToken>[0])

  expect(apiClient.post).toHaveBeenCalledWith(
    'https://api.dawahnigeria.com/api/register_push_token.php',
    expect.objectContaining({ expoPushToken: 'ExponentPushToken[test]' }),
    expect.anything(),
  )
})
