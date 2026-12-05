import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { setOnSessionExpired, tokenStore } from '@/lib/api';
import { installMatchMedia } from './utils';

beforeEach(() => {
  installMatchMedia(() => false);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setOnSessionExpired(null);
  tokenStore.clear();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.body.style.overflow = '';
});
