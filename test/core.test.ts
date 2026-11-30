import { describe, it, expect } from 'vitest';
import { placeholder, CORE_VERSION } from '../src/core/index.js';

describe('core', () => {
  it('exposes a placeholder', () => {
    expect(placeholder()).toBe('portmap core');
    expect(CORE_VERSION).toBe('0.1.0');
  });
});
