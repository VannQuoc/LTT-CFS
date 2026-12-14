import { createHash } from 'node:crypto';
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CopyObjectCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import type { CompletedPart, S3ClientConfig } from '@aws-sdk/client-s3';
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
  async getObjectPrefix(
    key: string,
    bytes: number,
    etag: string,
    abortSignal?: AbortSignal,
  ) {
    const { Body, ContentLength, ContentRange } = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        IfMatch: etag,
        Range: `bytes=0-${bytes - 1}`,
      }),
      abortSignal ? { abortSignal } : undefined,
    );
    if (
      !Body ||
      ContentLength !== bytes ||
      !ContentRange?.startsWith(`bytes 0-${bytes - 1}/`)
    ) {
      if (Body) await Body.transformToWebStream().cancel();
      throw new Error('Kho không trả đúng phần đầu tệp.');
    }
    return Body.transformToByteArray();
  }

  async *readStream(key: string, abortSignal?: AbortSignal, etag?: string) {
    const { Body } = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key, IfMatch: etag }),
      abortSignal ? { abortSignal } : undefined,
    );
    if (!Body) throw new Error('Object thiếu nội dung phản hồi.');
    const reader = Body.transformToWebStream().getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        yield value;
      }
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  }

  async putStream(
    key: string,
    source: AsyncIterable<Uint8Array>,
    contentType: string,
    abortSignal?: AbortSignal,
  ) {
    // S3 yêu cầu mỗi phần trừ phần cuối có ít nhất 5 MiB.
    const buffer = Buffer.allocUnsafe(8 * 1024 * 1024);
    const object = { Bucket: this.bucket, Key: key };
    const options = abortSignal ? { abortSignal } : undefined;
    let uploadId: string | undefined;
    let size = 0;
    const parts: CompletedPart[] = [];
    const upload = async () => {
      const PartNumber = parts.length + 1;
      if (PartNumber > 10_000) throw new Error('Vượt giới hạn số phần S3.');
      const { ETag } = await this.client.send(
        new UploadPartCommand({
          ...object,
          UploadId: uploadId,
          PartNumber,
          Body: buffer.subarray(0, size),
        }),
        options,
      );
      if (!ETag) throw new Error('Phần S3 thiếu ETag.');
      parts.push({ ETag, PartNumber });
      size = 0;
    };
    try {
      for await (const chunk of source) {
        for (let offset = 0; offset < chunk.length;) {
          if (size === buffer.length) {
            if (!uploadId) {
              const { UploadId } = await this.client.send(
                new CreateMultipartUploadCommand({
                  ...object,
                  ContentType: contentType,
                }),
                options,
              );
              if (!UploadId) throw new Error('S3 thiếu mã tải nhiều phần.');
              uploadId = UploadId;
            }
            await upload();
          }
          const bytes = Math.min(buffer.length - size, chunk.length - offset);
          buffer.set(chunk.subarray(offset, offset + bytes), size);
          size += bytes;
          offset += bytes;
        }
      }
      if (!uploadId) {
        await this.putObject(
          key,
          buffer.subarray(0, size),
          { contentType },
          abortSignal,
        );
        return;
      }
      await upload();
      await this.client.send(
        new CompleteMultipartUploadCommand({
          ...object,
          UploadId: uploadId,
          MultipartUpload: { Parts: parts },
        }),
        options,
      );
    } catch (error) {
      if (uploadId) {
        await this.client
          .send(
            new AbortMultipartUploadCommand({ ...object, UploadId: uploadId }),
          )
          .catch(() => undefined);
      }
      throw error;
    }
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

  presignGet(key: string, expiresIn: number, downloadName?: string) {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseCacheControl: 'private, no-store',
        ...(downloadName && {
          ResponseContentDisposition: `attachment; filename="${downloadName}"`,
        }),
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
    etag?: string,
  ) {
    await this.client.send(
      new CopyObjectCommand({
        Bucket: this.bucket,
        Key: key,
        CopySourceIfMatch: etag,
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
