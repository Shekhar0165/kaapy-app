export const mockAuth = { currentUser: null as null | { getIdToken: jest.Mock } };

export const getAuth = jest.fn(() => mockAuth);
/** Resolves to a confirmation whose confirm(code) a test can control. */
export const signInWithPhoneNumber = jest.fn();
export const signOut = jest.fn(async () => {
  mockAuth.currentUser = null;
});
