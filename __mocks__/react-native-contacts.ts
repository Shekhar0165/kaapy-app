const Contacts = {
  checkPermission: jest.fn(async () => 'authorized'),
  requestPermission: jest.fn(async () => 'authorized'),
  getAllWithoutPhotos: jest.fn(async () => [] as unknown[]),
};

export default Contacts;
