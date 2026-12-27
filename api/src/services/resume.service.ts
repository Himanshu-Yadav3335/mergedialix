import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { RESUME_LIMIT } from '@mergedialix/shared';
import { env } from '../config/env';
import { AppError } from '../errors/app-error';

const unavailable = () => new AppError(503, 'RESUME_UNAVAILABLE', 'Résumé storage is unavailable. Please try again later.');

function storage() {
  const { bucket, accessKeyId, secretAccessKey, endpoint, region } = env.careers;
  if (!bucket || !region || !accessKeyId || !secretAccessKey || (endpoint && !endpoint.startsWith('https://'))) {
    throw unavailable();
  }
  return new S3Client({
    region, endpoint, credentials: { accessKeyId, secretAccessKey },
    maxAttempts: 2, requestChecksumCalculation: 'WHEN_REQUIRED',
  });
}

export function decodeResume(input: string) {
  const pdf = Buffer.from(input, 'base64');
  if (pdf.length > RESUME_LIMIT || !/^%PDF-\d\.\d/.test(pdf.subarray(0, 8).toString('latin1'))
      || !pdf.subarray(-1024).toString('latin1').trimEnd().endsWith('%%EOF')) {
    throw new AppError(400, 'INVALID_RESUME', 'Choose a PDF résumé up to 2 MB.');
  }
  return pdf;
}

export const resumes = {
  ready() { storage().destroy(); },
  async save(Key: string, Body: Buffer) {
    const client = storage();
    try {
      await client.send(new PutObjectCommand({
        Bucket: env.careers.bucket, Key, Body, ContentType: 'application/pdf',
        ContentDisposition: 'attachment; filename="resume.pdf"', CacheControl: 'private, no-store',
      }), { abortSignal: AbortSignal.timeout(15000) });
    } catch { throw unavailable(); }
    finally { client.destroy(); }
  },
  async remove(Key: string) {
    const client = storage();
    try {
      await client.send(new DeleteObjectCommand({ Bucket: env.careers.bucket, Key }),
        { abortSignal: AbortSignal.timeout(8000) });
    } finally { client.destroy(); }
  },
  async link(Key: string) {
    const client = storage();
    try {
      return await getSignedUrl(client, new GetObjectCommand({
        Bucket: env.careers.bucket, Key, ResponseContentDisposition: 'attachment; filename="resume.pdf"',
      }), { expiresIn: 60 });
    } catch { throw unavailable(); }
    finally { client.destroy(); }
  },
};
