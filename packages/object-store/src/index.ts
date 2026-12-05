import { createHash } from 'node:crypto';
import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { S3ClientConfig } from '@aws-sdk/client-s3';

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
    );
  }

  async getObject(key: string): Promise<Uint8Array> {
    const { Body } = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    if (!Body) throw new Error('Object thiếu nội dung phản hồi.');
    return Body.transformToByteArray();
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
