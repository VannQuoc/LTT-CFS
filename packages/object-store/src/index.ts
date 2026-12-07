import { createHash } from 'node:crypto';
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { S3ClientConfig } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export type ObjectStoreOptions = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

export class ObjectStore {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(
    {
      endpoint,
      region,
      bucket,
      accessKeyId,
      secretAccessKey,
    }: ObjectStoreOptions,
    requestHandler?: S3ClientConfig['requestHandler'],
  ) {
    this.bucket = bucket;
    this.client = new S3Client({
      endpoint,
      region,
      credentials: { accessKeyId, secretAccessKey },
      forcePathStyle: true,
      // B2 nhận Content-MD5 cho PUT có Object Lock. Tránh checksum mặc định của SDK.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      ...(requestHandler && { requestHandler }),
    });
  }

  async putObject(
    key: string,
    body: string | Uint8Array,
    { contentType, lockUntil }: { contentType: string; lockUntil?: Date },
    abortSignal?: AbortSignal,
  ): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        ...(lockUntil && {
          ContentMD5: createHash('md5').update(body).digest('base64'),
          ObjectLockMode: 'COMPLIANCE',
          ObjectLockRetainUntilDate: lockUntil,
        }),
      }),
      abortSignal ? { abortSignal } : undefined,
    );
  }

  async getObject(
    key: string,
    etag?: string,
    abortSignal?: AbortSignal,
  ): Promise<Uint8Array> {
    const { Body } = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key, IfMatch: etag }),
      abortSignal ? { abortSignal } : undefined,
    );
    if (!Body) throw new Error('Object thiếu nội dung phản hồi.');
    return Body.transformToByteArray();
  }

  presignPut(key: string, bytes: number, type: string, expiresIn: number) {
    return getSignedUrl(
      this.client,
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ContentLength: bytes,
        ContentType: type,
        IfNoneMatch: '*',
      }),
      {
        expiresIn,
        signableHeaders: new Set([
          'content-length',
          'content-type',
          'if-none-match',
        ]),
      },
    );
  }

  presignGet(key: string, expiresIn: number) {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseCacheControl: 'private, no-store',
      }),
      { expiresIn },
    );
  }

  async headObject(key: string, abortSignal?: AbortSignal) {
    try {
      const info = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
        abortSignal ? { abortSignal } : undefined,
      );
      return {
        size: info.ContentLength,
        etag: info.ETag,
        type: info.ContentType,
      };
    } catch (error) {
      if (
        error instanceof Error &&
        ['NotFound', 'NoSuchKey'].includes(error.name)
      )
        return;
      throw error;
    }
  }

  async copyObject(
    sourceBucket: string,
    sourceKey: string,
    key: string,
    abortSignal?: AbortSignal,
  ) {
    await this.client.send(
      new CopyObjectCommand({
        Bucket: this.bucket,
        Key: key,
        CopySource: [sourceBucket, ...sourceKey.split('/')]
          .map(encodeURIComponent)
          .join('/'),
      }),
      abortSignal ? { abortSignal } : undefined,
    );
  }

  async deleteObject(key: string, abortSignal?: AbortSignal) {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
      abortSignal ? { abortSignal } : undefined,
    );
  }

  async *listKeys(prefix: string): AsyncGenerator<string> {
    let token: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: token,
        }),
      );
      for (const object of page.Contents ?? []) {
        if (object.Key !== undefined) yield object.Key;
      }
      if (!page.IsTruncated) return;
      const next = page.NextContinuationToken;
      if (!next || next === token)
        throw new Error('Không thể đọc trang object kế tiếp.');
      token = next;
    } while (token);
  }

  close(): void {
    this.client.destroy();
  }
}
