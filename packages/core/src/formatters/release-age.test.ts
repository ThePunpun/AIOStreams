import { it } from 'node:test';
import assert from 'node:assert/strict';
import '../index.js';
import StreamParser from '../parser/streams.js';
import { NewznabAddon } from '../builtins/newznab/addon.js';
import { BuiltinStreamParser } from '../presets/builtin.js';
import type { Addon, ParsedStream, Stream, UserData } from '../db/schemas.js';
import { CustomFormatter } from './custom.js';
import { formatReleaseAge } from './utils.js';

it('shows elapsed minutes, then whole hours and days without fabricating precision', (t) => {
  const now = 1_800_000_000;
  t.mock.method(Date, 'now', () => now * 1000);
  for (const [seconds, expected] of [
    [0, '<1m'],
    [59, '<1m'],
    [60, '1m'],
    [300, '5m'],
    [3599, '59m'],
    [3600, '1h'],
    [5400, '1h'],
    [86399, '23h'],
    [86400, '1d'],
  ] as const) {
    assert.equal(formatReleaseAge(1, now - seconds), expected);
  }
  assert.equal(formatReleaseAge(5 / 60), '5m');
  assert.equal(formatReleaseAge(1), '1h');
  assert.equal(formatReleaseAge(undefined), null);
  assert.equal(formatReleaseAge(0), null);
  assert.equal(formatReleaseAge(0, now + 1), null);
  assert.equal(formatReleaseAge(10, NaN), '10h');
});

it('carries the Newznab post time to the formatter without changing age filters', async (t) => {
  const now = 1_800_000_000;
  t.mock.method(Date, 'now', () => now * 1000);
  const name = 'Example.2026.1080p.mkv';
  const source = Object.assign(Object.create(NewznabAddon.prototype), {
    name: 'Test',
    userData: {},
    getSearchMetadata: async () => ({}),
    performSearch: async () => ({
      meta: { searchType: 'id', capabilities: { server: { title: 'Test' } } },
      results: [
        {
          title: name,
          size: 1e9,
          pubDate: new Date((now - 22000) * 1000).toUTCString(),
          newznab: { usenetdate: new Date((now - 300) * 1000).toUTCString() },
          enclosure: [
            {
              type: 'application/x-nzb',
              url: 'https://example.invalid/test.nzb',
            },
          ],
        },
      ],
    }),
  });
  const [nzb] = await source._searchNzbs({});
  const raw = source._createStream(
    { ...nzb, file: { name, index: 0, size: 1e9 } },
    'test',
    {}
  );
  const result = new BuiltinStreamParser({
    name: 'Test',
    preset: { id: 'a', type: 'newznab' },
  } as Addon).parse(raw);
  assert.ok(!('skip' in result));
  assert.equal(result.age, 1);
  const formatter = new CustomFormatter('{stream.age}', '{stream.ageHours}', {
    userData: {} as UserData,
  });
  const rendered = await formatter.format(result);
  assert.equal(rendered.name, '5m');
  assert.equal(rendered.description, '1');
});

it('preserves minute display alongside upstream whole-hour parser ages', (t) => {
  const now = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => now);
  class TestParser extends StreamParser {
    protected override get ageRegex() {
      return /age (\d+[mh])/;
    }
    read(input: Stream) {
      const parsed = {} as ParsedStream;
      const hours = this.getAge(input, parsed);
      return [hours, formatReleaseAge(hours, parsed.publishedAt)];
    }
  }
  const parser = new TestParser({} as Addon);
  const publishDate = new Date(now - 5 * 60_000).toISOString();
  assert.deepEqual(parser.read({ behaviorHints: { publishDate } }), [1, '5m']);
  assert.deepEqual(parser.read({ description: 'age 46m' }), [1, '46m']);
  assert.deepEqual(parser.read({ description: 'age 90m' }), [2, '1h']);
  assert.deepEqual(parser.read({ description: 'age 5h' }), [5, '5h']);
});
