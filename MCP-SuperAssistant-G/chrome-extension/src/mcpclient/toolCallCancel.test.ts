import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import { createToolCancelledError, isToolCancelledError } from '@extension/shared';
import { McpClient } from './core/McpClient.js';

test('isToolCancelledError distinguishes explicit cancellation from ordinary tool failures', () => {
  assert.equal(isToolCancelledError(createToolCancelledError()), true);
  assert.equal(isToolCancelledError(Object.assign(new Error('anything'), { name: 'AbortError' })), true);
  assert.equal(isToolCancelledError(new Error('The operation was aborted')), true);
  assert.equal(isToolCancelledError(new Error('git rebase aborted due to merge conflicts')), false);
  assert.equal(isToolCancelledError(new Error('Invalid argument: timeout_secs must be positive')), false);
  assert.equal(isToolCancelledError(null), false);
});

test('McpClient.callTool aborts slow tool mid-flight via AbortSignal without dropping connection', async () => {
  const pendingTimers = new Set<ReturnType<typeof setTimeout>>();

  const server = http.createServer((req, res) => {
    if (req.method === 'DELETE') {
      res.writeHead(200);
      res.end();
      return;
    }
    let body = '';
    req.on('data', chunk => {
      body += chunk;
    });
    req.on('end', () => {
      const msg = body ? JSON.parse(body) : {};
      if (msg.method === 'initialize') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: msg.id,
            result: {
              protocolVersion: '2025-03-26',
              capabilities: { tools: {} },
              serverInfo: { name: 'cancel-test-server', version: '1.0.0' },
            },
          }),
        );
        return;
      }
      if (msg.method === 'notifications/initialized') {
        res.writeHead(202);
        res.end();
        return;
      }
      if (msg.method === 'tools/list') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: msg.id,
            result: {
              tools: [
                { name: 'slow_hang', description: 'Slow tool', inputSchema: { type: 'object', properties: {} } },
                { name: 'fast_ok', description: 'Fast tool', inputSchema: { type: 'object', properties: {} } },
              ],
            },
          }),
        );
        return;
      }
      if (msg.method === 'tools/call') {
        if (msg.params?.name === 'slow_hang') {
          const t = setTimeout(() => {
            pendingTimers.delete(t);
            if (!res.writableEnded) {
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: 'late' }] } }));
            }
          }, 15_000);
          pendingTimers.add(t);
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: msg.id,
            result: { content: [{ type: 'text', text: 'fast-success' }] },
          }),
        );
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id ?? null, result: {} }));
    });
  });

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const uri = `http://127.0.0.1:${address.port}/mcp`;

  const client = new McpClient();
  await client.initialize();
  await client.connect({ uri, type: 'streamable-http' });

  try {
    const controller = new AbortController();
    const t0 = Date.now();
    setTimeout(() => controller.abort(createToolCancelledError()), 80);

    await assert.rejects(
      () => client.callTool('slow_hang', {}, 'test', { signal: controller.signal }),
      err => isToolCancelledError(err),
    );

    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 2000, `Expected quick cancellation (<2000ms), took ${elapsed}ms`);
    assert.equal(client.isConnected(), true, 'Cancellation must NOT disconnect the MCP client');

    // Subsequent fast call must still succeed on the same connection
    const fastRes = await client.callTool('fast_ok', {}, 'test');
    assert.equal(fastRes.content?.[0]?.text, 'fast-success');
  } finally {
    for (const t of pendingTimers) clearTimeout(t);
    await client.disconnect();
    server.close();
  }
});
