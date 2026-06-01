import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3ServiceException,
} from "@aws-sdk/client-s3";

import { s3Client } from "../config/aws.js";
import { env } from "../config/env.js";
import { ensureDir } from "../utils/fs.js";

export async function downloadS3ObjectToFile(
  key: string,
  destinationPath: string
): Promise<void> {
  await ensureDir(path.dirname(destinationPath));

  try {
    const response = await s3Client.send(
      new GetObjectCommand({
        Bucket: env.s3Bucket,
        Key: key,
      })
    );

    if (!response.Body) {
      throw new Error(`S3 object body is empty for key: ${key}`);
    }

    await pipeline(response.Body as NodeJS.ReadableStream, fs.createWriteStream(destinationPath));
  } catch (error) {
    if (
      error instanceof S3ServiceException &&
      (error.name === "NoSuchKey" || error.$metadata.httpStatusCode === 404)
    ) {
      throw new Error(`S3 object not found: ${key}`);
    }

    throw new Error(
      `Failed to download S3 object "${key}": ${
        error instanceof Error ? error.message : "Unknown S3 error"
      }`
    );
  }
}

export async function uploadFileToS3(
  sourcePath: string,
  key: string,
  contentType: string
): Promise<void> {
  try {
    await s3Client.send(
      new PutObjectCommand({
        Bucket: env.s3Bucket,
        Key: key,
        Body: fs.createReadStream(sourcePath),
        ContentType: contentType,
      })
    );
  } catch (error) {
    throw new Error(
      `Failed to upload file to S3 key "${key}": ${
        error instanceof Error ? error.message : "Unknown S3 error"
      }`
    );
  }
}

export async function headS3Object(key: string): Promise<boolean> {
  try {
    await s3Client.send(
      new HeadObjectCommand({
        Bucket: env.s3Bucket,
        Key: key,
      })
    );
    return true;
  } catch (error) {
    if (
      error instanceof S3ServiceException &&
      (error.name === "NotFound" ||
        error.name === "NoSuchKey" ||
        error.$metadata.httpStatusCode === 404)
    ) {
      return false;
    }

    throw new Error(
      `Failed to inspect S3 object "${key}": ${
        error instanceof Error ? error.message : "Unknown S3 error"
      }`
    );
  }
}
