import { describe, it, expect } from 'vitest';
import { openService, serviceUrl } from '../src/core/open.js';

describe('openService', () => {
  it('builds URL and calls injected opener', () => {
    const calls: string[] = [];
    const url = openService(8080, { open: (u) => calls.push(u) });
    expect(url).toBe('http://127.0.0.1:8080/');
    expect(calls).toEqual(['http://127.0.0.1:8080/']);
  });
  it('serviceUrl respects host', () => {
    expect(serviceUrl(3000, 'localhost')).toBe('http://localhost:3000/');
  });
});
