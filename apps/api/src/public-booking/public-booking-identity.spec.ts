import { SimulatedPublicBookingVerificationProvider } from './public-booking-identity.service.js';

describe('public contact verification simulator', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('requires explicit activation in a supported environment', async () => {
    const simulator = new SimulatedPublicBookingVerificationProvider();
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('PUBLIC_BOOKING_SIMULATOR', 'false');
    expect(simulator.available).toBe(false);
    await expect(
      simulator.send('phone', '+351910000002', '000123'),
    ).rejects.toThrow();

    vi.stubEnv('PUBLIC_BOOKING_SIMULATOR', 'true');
    await simulator.send('phone', '+351910000002', '000123');
    expect(simulator.takeDelivery('phone', '+351910000003')).toBeUndefined();
    expect(simulator.takeDelivery('phone', '+351910000002')).toBe('000123');
    expect(simulator.takeDelivery('phone', '+351910000002')).toBeUndefined();
  });

  it('blocks verification and recovery delivery in production even when configured', async () => {
    const simulator = new SimulatedPublicBookingVerificationProvider();
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('PUBLIC_BOOKING_SIMULATOR', 'true');
    expect(simulator.available).toBe(false);
    await expect(
      simulator.send('email', 'contact@example.test', '000123'),
    ).rejects.toThrow();
    await expect(
      simulator.sendRecoveryLink(
        'contact@example.test',
        'https://example.test/',
      ),
    ).rejects.toThrow();
  });
});
