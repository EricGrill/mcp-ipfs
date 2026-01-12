import { describe, it, expect } from 'vitest';
import type { IPFSBackend, PeerInfo, AddOptions } from '../../src/backends/interface.js';

describe('Backend Interface', () => {
  it('exports required types', () => {
    // Type-level test - if this compiles, the interface is correct
    const mockBackend: Partial<IPFSBackend> = {
      isRunning: () => false,
    };
    expect(mockBackend.isRunning?.()).toBe(false);
  });

  it('AddOptions has correct shape', () => {
    const options: AddOptions = { pin: true, wrapWithDirectory: false };
    expect(options.pin).toBe(true);
  });
});
