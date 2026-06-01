import { S3Client } from "@aws-sdk/client-s3";
import { SQSClient } from "@aws-sdk/client-sqs";
import { env } from "./env.js";
export const s3Client = new S3Client({
    region: env.awsRegion,
});
export const sqsClient = new SQSClient({
    region: env.awsRegion,
});
