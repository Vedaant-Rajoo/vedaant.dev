import assert from 'node:assert/strict';
import { test } from 'node:test';
import { labelCodeBlocks } from './prose';

test('labelCodeBlocks adds region names from safe data-language attributes and falls back cleanly', () => {
  const input = [
    '<pre class="astro-code" tabindex="0" data-language="fish"><code>echo hi</code></pre>',
    '<pre tabindex="0" data-language="plaintext"><code>plain</code></pre>',
    '<pre tabindex="0" data-language="text"><code>text</code></pre>',
    '<pre tabindex="0"><code>no lang</code></pre>',
    '<pre tabindex="0" data-language="bad&quot;lang"><code>unsafe</code></pre>',
    '<pre tabindex="0" data-language="ts" aria-label="Custom"><code>kept</code></pre>',
    '<pre tabindex="0" data-language="ts" aria-labelledby="id-1"><code>kept</code></pre>',
  ].join('\n');

  const out = labelCodeBlocks(input);
  assert.match(out, /data-language="fish" role="region" aria-label="fish code">/);
  assert.match(out, /data-language="plaintext" role="region" aria-label="Code block">/);
  assert.match(out, /data-language="text" role="region" aria-label="Code block">/);
  assert.match(out, /<pre tabindex="0" role="region" aria-label="Code block">/);
  assert.match(out, /data-language="bad&quot;lang" role="region" aria-label="Code block">/);
  assert.match(out, /data-language="ts" aria-label="Custom">/);
  assert.match(out, /data-language="ts" aria-labelledby="id-1">/);
});
