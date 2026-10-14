export const statusCodes = {
  IN_PROGRESS: 'IN_PROGRESS',
  PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
  SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
} as const;

export const GoogleSignin = {
  configure: jest.fn(),
  hasPlayServices: jest.fn(async () => undefined),
  signIn: jest.fn(async () => ({ data: { idToken: 'test-id-token' } })),
  signOut: jest.fn(async () => undefined),
};

export const isErrorWithCode = (error: unknown): error is { code: string } =>
  typeof error === 'object' && error !== null && 'code' in error;

export const isSuccessResponse = (response: unknown): response is { data: { idToken: string } } =>
  typeof response === 'object' && response !== null && 'data' in response;