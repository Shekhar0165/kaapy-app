import ReactTestRenderer from 'react-test-renderer';

/**
 * Trees rendered by test-utils/render. Kept apart from render.tsx (which
 * imports the app) so the jest setup file can import it without loading app
 * modules before a test file's jest.mock calls.
 */
export const mountedTrees = new Set<ReactTestRenderer.ReactTestRenderer>();

/** Unmounts every tree a test rendered, so timers (toasts, countdowns) can't fire after it ends. */
export async function unmountAll(): Promise<void> {
  const trees = [...mountedTrees];
  mountedTrees.clear();
  for (const tree of trees) {
    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  }
}
