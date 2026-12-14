import { unmountAll } from './mounted';

// Every rendered screen is unmounted after its test, so its timers stop with it.
afterEach(unmountAll);
