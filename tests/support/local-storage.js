import { createServer } from 'node:http';
import { once } from 'node:events';

// A loopback fixture for collaborative browser tests. Neon signing and real bucket
// permissions are covered separately by tests/e2e/media.test.js.
export async function startLocalStorage(t, { failDelete } = {}) {
  const objects = new Map();
  const storage = createServer(async (req, res) => {
    if (req.headers.origin) {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || 'content-type');
    }
    const { pathname: path, searchParams } = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'OPTIONS') return res.writeHead(204).end();
    if (req.method === 'GET' && searchParams.get('list-type') === '2') {
      const keys = [...objects.keys()].map(key => key.slice('/uploads/'.length)).filter(key => key.startsWith(searchParams.get('prefix')));
      const contents = keys.map(key => `<Contents><Key>${key}</Key></Contents>`).join('');
      res.writeHead(200, { 'Content-Type': 'application/xml' });
      return res.end(`<ListBucketResult><IsTruncated>false</IsTruncated>${contents}</ListBucketResult>`);
    }
    if (!path.startsWith('/uploads/boards/')) return res.writeHead(404).end();
    if (req.method === 'PUT') {
      const parts = [];
      let size = 0;
      for await (const part of req) {
        size += part.length;
        if (size > 2 * 1024 * 1024) return res.writeHead(413).end();
        parts.push(part);
      }
      objects.set(path, Buffer.concat(parts));
      return res.writeHead(200).end();
    }
    if (req.method === 'DELETE') {
      if (failDelete?.(path)) return res.writeHead(403).end();
      objects.delete(path);
      return res.writeHead(204).end();
    }
    const bytes = objects.get(path);
    if (!bytes) return res.writeHead(404, { 'Content-Type': 'application/xml' }).end('<Error><Code>NoSuchKey</Code></Error>');
    res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': bytes.length });
    res.end(req.method === 'HEAD' ? undefined : bytes);
  });
  storage.listen(0, '127.0.0.1');
  await once(storage, 'listening');
  t.after(() => storage.close());
  return {
    AWS_ENDPOINT_URL_S3: 'http://127.0.0.1:' + storage.address().port,
    AWS_ACCESS_KEY_ID: 'local-fixture-key',
    AWS_SECRET_ACCESS_KEY: 'local-fixture-secret',
    AWS_REGION: 'us-east-1',
  };
}
