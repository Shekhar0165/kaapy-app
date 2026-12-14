/** react-native-razorpay in tests: Checkout never opens; tests set what `open` resolves or rejects with. */
const RazorpayCheckout = {
  open: jest.fn(async (options: { order_id?: string }) => ({
    razorpay_order_id: options.order_id,
    razorpay_payment_id: 'pay_test',
    razorpay_signature: 'sig_test',
  })),
};

export default RazorpayCheckout;
