// 32 random bytes, unpadded base64url: the `retry_key` every managed refresh carries.
export const REFRESH_RETRY_KEY_SHAPE = /^[A-Za-z0-9_-]{43}$/;

// Asserts every `refreshSession` call sent `refreshToken` with one and the same
// well-formed retry key (a resend under another key would be a replay), and
// returns that key.
export function expectRefreshesShareOneRetryKey(
  refreshSession: unknown,
  refreshToken: string,
  times: number,
): string {
  const mock = refreshSession as jest.Mock;
  expect(mock).toHaveBeenCalledTimes(times);
  const calls = mock.mock.calls as unknown[][];
  const retryKey = calls[0]?.[1];
  expect(retryKey).toEqual(expect.stringMatching(REFRESH_RETRY_KEY_SHAPE));
  for (const call of calls) {
    expect(call).toEqual([refreshToken, retryKey]);
  }
  return retryKey as string;
}
