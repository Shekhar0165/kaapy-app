import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import * as imagePicker from 'react-native-image-picker';

import type { KycView } from '../src/api/kyc';
import { KycScreen } from '../src/screens/KycScreen';
import { apiError, render } from '../test-utils/render';

jest.mock('../src/services/camera', () => ({ askCameraPermission: jest.fn(async () => 'granted') }));

// Resolves to __mocks__/image-picker.ts through jest's moduleNameMapper.
const picker = jest.mocked(imagePicker);

const none: KycView = {
  aadhaarLast4: null,
  available: true,
  decidedAt: null,
  nameOnCard: null,
  rejectCode: null,
  rejectReason: null,
  required: true,
  status: 'none',
  submittedAt: null,
};

jest.setTimeout(30000);

beforeEach(() => {
  jest.clearAllMocks();
  picker.launchCamera.mockImplementation(async () => ({ assets: [{ type: 'image/jpeg', uri: 'file:///photo.jpg' }] }) as never);
});

async function addPhoto(screen: Awaited<ReturnType<typeof render>>, label: string, choice?: string) {
  await screen.press(label);
  // The selfie opens the camera straight away: let it finish.
  await ReactTestRenderer.act(async () => undefined);
  if (choice) {
    // Camera or gallery, in the popup.
    await screen.pressPopupButton(choice);
    await ReactTestRenderer.act(async () => undefined);
  }
}

describe('KYC screen', () => {
  test('shop: front, back and a selfie, then verified at once', async () => {
    const load = jest.fn(async () => none);
    const submit = jest.fn(async () => ({ ...none, aadhaarLast4: '4321', nameOnCard: 'Ravi Verma', status: 'verified' as const }));
    const screen = await render(<KycScreen load={load} onBack={jest.fn()} role="shop" submit={submit} />);
    expect(screen.text()).toContain('Aadhaar front');
    expect(screen.text()).toContain('Aadhaar back');
    expect(screen.text()).toContain('Selfie');

    await screen.pressButton('Send for verification');
    expect(screen.text()).toContain('Please add all the photos.');
    expect(submit).not.toHaveBeenCalled();

    await addPhoto(screen, 'Aadhaar front', 'Take photo');
    await addPhoto(screen, 'Aadhaar back', 'Take photo');
    await screen.pressButton('Send for verification');
    expect(submit).not.toHaveBeenCalled();
    await addPhoto(screen, 'Selfie');
    expect(picker.launchCamera).toHaveBeenLastCalledWith(expect.objectContaining({ cameraType: 'front' }));
    await screen.pressButton('Send for verification');
    expect(submit).toHaveBeenCalledWith({
      back: { fileName: undefined, type: 'image/jpeg', uri: 'file:///photo.jpg' },
      front: { fileName: undefined, type: 'image/jpeg', uri: 'file:///photo.jpg' },
      selfie: { fileName: undefined, type: 'image/jpeg', uri: 'file:///photo.jpg' },
    });
    expect(screen.text()).toContain('KYC verified');
    expect(screen.text()).toContain('Aadhaar ending 4321');
  });

  test('customer: the selfie uses the front camera, never the gallery', async () => {
    const screen = await render(
      <KycScreen load={jest.fn(async () => none)} onBack={jest.fn()} role="customer" submit={jest.fn()} />,
    );
    await addPhoto(screen, 'Selfie');
    expect(picker.launchCamera).toHaveBeenCalledWith(expect.objectContaining({ cameraType: 'front' }));
    expect(picker.launchImageLibrary).not.toHaveBeenCalled();
  });

  test('shows the reason when not accepted, and the error when the Aadhaar is already used', async () => {
    const load = jest.fn(async () => ({ ...none, rejectCode: 'masked_number', status: 'rejected' as const }));
    const submit = jest.fn(async () => {
      throw apiError(409, { code: 'aadhaar_already_used' });
    });
    const screen = await render(<KycScreen load={load} onBack={jest.fn()} role="shop" submit={submit} />);
    expect(screen.text()).toContain('KYC not accepted');
    expect(screen.text()).toContain('This is a masked Aadhaar');
    await addPhoto(screen, 'Aadhaar front', 'Take photo');
    await addPhoto(screen, 'Aadhaar back', 'Take photo');
    await addPhoto(screen, 'Selfie');
    await screen.pressButton('Send for verification');
    expect(screen.text()).toContain('already linked to another Kaapy account');
  });

  test('under review: a status card with Check status', async () => {
    const load = jest.fn(async () => ({ ...none, status: 'pending_review' as const }));
    const screen = await render(<KycScreen load={load} onBack={jest.fn()} role="customer" submit={jest.fn()} />);
    expect(screen.text()).toContain('Under review');
    await screen.pressButton('Check status');
    expect(load).toHaveBeenCalledTimes(2);
  });

  test('shop verified: a popup with the next step, Add bank account', async () => {
    const onVerified = jest.fn();
    const submit = jest.fn(async () => ({ ...none, aadhaarLast4: '4321', status: 'verified' as const }));
    const screen = await render(
      <KycScreen load={jest.fn(async () => none)} onBack={jest.fn()} onVerified={onVerified} role="shop" submit={submit} />,
    );
    await addPhoto(screen, 'Aadhaar front', 'Take photo');
    await addPhoto(screen, 'Aadhaar back', 'Take photo');
    await addPhoto(screen, 'Selfie');
    await screen.pressButton('Send for verification');
    expect(screen.text()).toContain('You can now add your bank account and withdraw your money.');
    await screen.pressButton('Add bank account');
    expect(onVerified).toHaveBeenCalled();
    expect(screen.text()).not.toContain('You can now add your bank account');
  });

  test('sent for review: a popup saying how long it takes', async () => {
    const submit = jest.fn(async () => ({ ...none, status: 'pending_review' as const }));
    const screen = await render(
      <KycScreen load={jest.fn(async () => none)} onBack={jest.fn()} role="customer" submit={submit} />,
    );
    await addPhoto(screen, 'Aadhaar front', 'Take photo');
    await addPhoto(screen, 'Aadhaar back', 'Take photo');
    await addPhoto(screen, 'Selfie');
    await screen.pressButton('Send for verification');
    expect(screen.text()).toContain('Sent for review');
    expect(screen.text()).toContain('This usually takes less than a day.');
    await screen.pressButton('OK');
    expect(screen.text()).not.toContain('Sent for review');
    expect(screen.text()).toContain('Under review');
  });

  test('says so when KYC is not set up on the server', async () => {
    const screen = await render(
      <KycScreen load={jest.fn(async () => ({ ...none, available: false }))} onBack={jest.fn()} role="shop" submit={jest.fn()} />,
    );
    expect(screen.text()).toContain("KYC isn't available right now");
    expect(screen.text()).not.toContain('Send for verification');
  });
});
