import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { expect, it, vi } from 'vitest';
import { ObjectStore } from '../src/index.js';

function fakeStore(...bodies: string[]) {
  const handle = vi.fn(
    async (_request: {
      method: string;
      hostname: string;
      path: string;
      headers: Record<string, string>;
      query?: Record<string, unknown>;
      body?: unknown;
    }) => ({
      response: {
        statusCode: 200,
        headers: {},
        body: Readable.from([Buffer.from(bodies.shift() ?? '')]),
      },
    }),
  );
  const store = new ObjectStore(
    {
      endpoint: 'https://s3.example.test',
      region: 'us-east-005',
      bucket: 'ops-erasure',
      accessKeyId: 'fixture-id',
      secretAccessKey: 'fixture-key',
    },
    { handle },
  );
  return { store, handle };
}

it('tải ZIP theo nhiều phần và giữ thứ tự dữ liệu', async () => {
  const { store, handle } = fakeStore(
    '<InitiateMultipartUploadResult><UploadId>fixture</UploadId></InitiateMultipartUploadResult>',
    '',
    '',
    '<CompleteMultipartUploadResult><Key>exports/data.zip</Key></CompleteMultipartUploadResult>',
  );
  const respond = handle.getMockImplementation()!;
  handle.mockImplementation(async (req) => {
    const result = await respond(req);
    return req.method === 'PUT'
      ? {
          response: { ...result.response, headers: { etag: '"fixture-etag"' } },
        }
      : result;
  });
  const bytes = 8 * 1024 * 1024;
  await store.putStream(
    'exports/data.zip',
    (async function* () {
      yield Buffer.alloc(bytes, 1);
      yield Uint8Array.of(2);
    })(),
    'application/zip',
  );
  expect(handle.mock.calls.map(([request]) => request.method)).toEqual([
    'POST',
    'PUT',
    'PUT',
    'POST',
  ]);
  expect(handle.mock.calls[1]?.[0].headers['content-length']).toBe(
    String(bytes),
  );
  expect(handle.mock.calls[2]?.[0].headers['content-length']).toBe('1');
  expect(String(handle.mock.calls[3]?.[0].body)).toContain(
    '<PartNumber>2</PartNumber>',
  );
});

it('gửi PUT theo đường dẫn bucket với checksum MD5 và thời hạn COMPLIANCE', async () => {
  const { store, handle } = fakeStore();
  const body = '{"text":"xoá"}';
  const lockUntil = new Date('2027-04-04T12:00:00.000Z');
  await store.putObject('ledger/object.json', body, {
    contentType: 'application/json',
    lockUntil,
  });
  const request = handle.mock.calls[0]?.[0];
  expect(request).toMatchObject({
    hostname: 's3.example.test',
    method: 'PUT',
    path: '/ops-erasure/ledger/object.json',
    body,
    headers: {
      'content-md5': createHash('md5').update(body).digest('base64'),
      'content-type': 'application/json',
      'x-amz-object-lock-mode': 'COMPLIANCE',
    },
  });
  expect(
    Date.parse(request?.headers['x-amz-object-lock-retain-until-date'] ?? ''),
  ).toBe(lockUntil.getTime());
  expect(request?.headers).not.toHaveProperty('x-amz-sdk-checksum-algorithm');
  await store.putObject('plain', 'text', { contentType: 'text/plain' });
  expect(handle.mock.calls[1]?.[0].headers).not.toHaveProperty(
    'x-amz-object-lock-mode',
  );
});

it('đọc nội dung và tiếp tục cho đến trang cuối cùng', async () => {
  const { store, handle } = fakeStore(
    '<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>next</NextContinuationToken><Contents><Key>ledger/a</Key></Contents></ListBucketResult>',
    '<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>ledger/b</Key></Contents></ListBucketResult>',
    'nhật ký',
  );
  const keys = [];
  for await (const key of store.listKeys('ledger/')) keys.push(key);
  expect(keys).toEqual(['ledger/a', 'ledger/b']);
  expect(handle.mock.calls[0]?.[0].query).toMatchObject({ prefix: 'ledger/' });
  expect(handle.mock.calls[1]?.[0].query).toMatchObject({
    prefix: 'ledger/',
    'continuation-token': 'next',
  });
  expect(new TextDecoder().decode(await store.getObject('ledger/b'))).toBe(
    'nhật ký',
  );
  expect(handle.mock.calls[2]?.[0]).toMatchObject({
    method: 'GET',
    path: '/ops-erasure/ledger/b',
  });
});

it('báo lỗi khi máy chủ báo còn trang nhưng thiếu token', async () => {
  const { store } = fakeStore(
    '<ListBucketResult><IsTruncated>true</IsTruncated></ListBucketResult>',
  );
  await expect(store.listKeys('ledger/').next()).rejects.toThrow(
    'Không thể đọc trang',
  );
});

it('ký PUT theo đúng khoá, dung lượng, loại và điều kiện tạo mới', async () => {
  const { store, handle } = fakeStore();
  const signed = new URL(
    await store.presignPut('uploads/fixture', 42, 'image/png', 600),
  );
  expect(signed.pathname).toBe('/ops-erasure/uploads/fixture');
  expect(signed.searchParams.get('X-Amz-Expires')).toBe('600');
  expect(signed.searchParams.get('X-Amz-SignedHeaders')?.split(';')).toEqual([
    'content-length',
    'content-type',
    'host',
    'if-none-match',
  ]);
  expect(handle).not.toHaveBeenCalled();
  store.close();
});
