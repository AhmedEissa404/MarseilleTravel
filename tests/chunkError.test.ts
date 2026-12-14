import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHUNK_RELOAD_KEY,
  CHUNK_RELOAD_WINDOW_MS,
  isChunkLoadError,
  markChunkReload,
  shouldAutoReloadForChunk,
  type ReloadGuardStorage,
} from '../src/utils/chunkError.ts';

function memoryStorage(initial: Record<string, string> = {}): ReloadGuardStorage & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

test('stale chunk failures are recognised across browsers', () => {
  const chunkErrors = [
    Object.assign(new Error('Loading chunk 42 failed.'), { name: 'ChunkLoadError' }),
    new Error('Failed to fetch dynamically imported module: https://example.com/assets/ReportsView-abc.js'),
    new Error('error loading dynamically imported module'),
    new Error('Importing a module script failed.'),
    new Error('Unable to preload CSS for /assets/ReportsView-abc.css'),
  ];
  for (const error of chunkErrors) {
    assert.equal(isChunkLoadError(error), true, error.message);
  }
});

test('ordinary render errors are not treated as chunk failures', () => {
  assert.equal(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'map')")), false);
  assert.equal(isChunkLoadError(new Error('Network request failed')), false);
  assert.equal(isChunkLoadError(null), false);
  assert.equal(isChunkLoadError(undefined), false);
  assert.equal(isChunkLoadError(''), false);
});

test('auto reload is allowed once, then refused inside the guard window', () => {
  const storage = memoryStorage();
  const now = 1_000_000;

  assert.equal(shouldAutoReloadForChunk(storage, now), true);
  markChunkReload(storage, now);
  assert.equal(storage.data[CHUNK_RELOAD_KEY], String(now));

  // The reload did not fix it: a second failure moments later must show the
  // fallback instead of looping the page.
  assert.equal(shouldAutoReloadForChunk(storage, now + 5_000), false);
  assert.equal(
    shouldAutoReloadForChunk(storage, now + CHUNK_RELOAD_WINDOW_MS - 1),
    false
  );

  // A later deploy in the same tab may reload again.
  assert.equal(
    shouldAutoReloadForChunk(storage, now + CHUNK_RELOAD_WINDOW_MS),
    true
  );
});

test('guard storage problems never block the first recovery reload', () => {
  assert.equal(shouldAutoReloadForChunk(null), true);
  const throwing: ReloadGuardStorage = {
    getItem: () => {
      throw new Error('denied');
    },
    setItem: () => {
      throw new Error('denied');
    },
  };
  assert.equal(shouldAutoReloadForChunk(throwing), true);
  markChunkReload(throwing); // must not throw
});

test('an unparsable guard value refuses reload instead of looping', () => {
  const storage = memoryStorage({ [CHUNK_RELOAD_KEY]: 'not-a-time' });
  assert.equal(shouldAutoReloadForChunk(storage), false);
});
