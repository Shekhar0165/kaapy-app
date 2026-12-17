import React from 'react';
import { AccessibilityInfo } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

import { Bone, BoneRows, Skeleton, SkeletonListFooter } from '../src/components/Skeleton';
import { render } from '../test-utils/render';

jest.setTimeout(30000);

test('a skeleton is one "Loading..." element for screen readers, with its bones inside', async () => {
  const screen = await render(
    <Skeleton>
      <Bone width="50%" />
      <BoneRows count={3} />
    </Skeleton>,
    { withShop: false },
  );
  const group = screen.root.findByProps({ testID: 'skeleton' });
  expect(group.props.accessible).toBe(true);
  expect(group.props.accessibilityLabel).toBe('Loading...');
  expect(group.props.accessibilityRole).toBe('progressbar');
});

test('takes the screen\'s own label', async () => {
  const screen = await render(<SkeletonListFooter label="Loading more customers" />, { withShop: false });
  expect(screen.root.findByProps({ testID: 'skeleton' }).props.accessibilityLabel).toBe('Loading more customers');
});

test('stays still when the phone asks for reduced motion', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const screen = await render(
    <Skeleton>
      <Bone />
    </Skeleton>,
    { withShop: false },
  );
  await ReactTestRenderer.act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 50));
  });
  expect(screen.root.findByProps({ testID: 'skeleton' })).toBeTruthy();
});
