const Share = {
  Social: { WHATSAPP: 'whatsapp', WHATSAPPBUSINESS: 'whatsappbusiness' },
  open: jest.fn(async () => ({ dismissedAction: false, message: '', success: true })),
  shareSingle: jest.fn(async () => ({ message: '', success: true })),
  isPackageInstalled: jest.fn(async () => ({ isInstalled: true, message: '' })),
};

export default Share;
export const Social = { Whatsapp: 'whatsapp', Whatsappbusiness: 'whatsappbusiness' };
