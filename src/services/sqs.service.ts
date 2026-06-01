import {
  ChangeMessageVisibilityCommand,
  DeleteMessageCommand,
  ReceiveMessageCommand,
} from "@aws-sdk/client-sqs";

import { sqsClient } from "../config/aws.js";
import { env } from "../config/env.js";
import type { RenderJobMessage } from "../types/render-job.types.js";

export interface ReceivedRenderMessage {
  message: RenderJobMessage;
  receiptHandle: string;
  rawMessageId?: string;
}

function isRenderJobMessage(value: unknown): value is RenderJobMessage {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<RenderJobMessage>;

  return (
    candidate.eventType === "VIDEO_RENDER_REQUESTED" &&
    typeof candidate.jobId === "string" &&
    typeof candidate.videoId === "string" &&
    typeof candidate.inputS3Key === "string" &&
    typeof candidate.outputS3Key === "string" &&
    Array.isArray(candidate.captions) &&
    typeof candidate.stylePreset === "string" &&
    typeof candidate.musicTrackId === "string" &&
    typeof candidate.requestedAt === "string"
  );
}

export async function receiveRenderMessages(): Promise<ReceivedRenderMessage[]> {
  const response = await sqsClient.send(
    new ReceiveMessageCommand({
      QueueUrl: env.sqsRenderQueueUrl,
      MaxNumberOfMessages: 1,
      WaitTimeSeconds: 20,
      VisibilityTimeout: 300,
      MessageAttributeNames: ["All"],
      AttributeNames: ["All"],
    })
  );

  const messages = response.Messages ?? [];
  const parsed: ReceivedRenderMessage[] = [];

  for (const rawMessage of messages) {
    if (!rawMessage.Body || !rawMessage.ReceiptHandle) {
      if (rawMessage.ReceiptHandle) {
        await deleteRenderMessage(rawMessage.ReceiptHandle);
      }
      continue;
    }

    let payload: unknown;

    try {
      payload = JSON.parse(rawMessage.Body);
    } catch {
      await deleteRenderMessage(rawMessage.ReceiptHandle);
      continue;
    }

    if (!isRenderJobMessage(payload)) {
      await deleteRenderMessage(rawMessage.ReceiptHandle);
      continue;
    }

    parsed.push({
      message: payload,
      receiptHandle: rawMessage.ReceiptHandle,
      rawMessageId: rawMessage.MessageId,
    });
  }

  return parsed;
}

export async function deleteRenderMessage(receiptHandle: string): Promise<void> {
  await sqsClient.send(
    new DeleteMessageCommand({
      QueueUrl: env.sqsRenderQueueUrl,
      ReceiptHandle: receiptHandle,
    })
  );
}

export async function changeMessageVisibility(
  receiptHandle: string,
  visibilityTimeout: number
): Promise<void> {
  await sqsClient.send(
    new ChangeMessageVisibilityCommand({
      QueueUrl: env.sqsRenderQueueUrl,
      ReceiptHandle: receiptHandle,
      VisibilityTimeout: visibilityTimeout,
    })
  );
}
