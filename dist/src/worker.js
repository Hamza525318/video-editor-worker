import pino from "pino";
import { env } from "./config/env.js";
import { markJobCompleted, markJobFailed, markJobStarted } from "./services/backend.service.js";
import { renderVideo } from "./services/ffmpeg.service.js";
import { downloadS3ObjectToFile, uploadFileToS3 } from "./services/s3.service.js";
import { deleteRenderMessage, receiveRenderMessages, } from "./services/sqs.service.js";
import { createJobPaths, ensureDir, removeDirSafe } from "./utils/fs.js";
import { getMusicS3Key } from "./utils/music.js";
const logger = pino({
    level: process.env.LOG_LEVEL || "info",
});
const watermarkS3Key = "video-editor/assets/watermark.png";
let isShuttingDown = false;
let isProcessing = false;
async function processJob(receivedMessage) {
    const job = receivedMessage.message;
    const paths = createJobPaths(job.jobId);
    logger.info({
        jobId: job.jobId,
        videoId: job.videoId,
        inputS3Key: job.inputS3Key,
        outputS3Key: job.outputS3Key,
        stylePreset: job.stylePreset,
        musicTrackId: job.musicTrackId,
    }, "Worker job received.");
    try {
        await ensureDir(paths.jobDir);
        logger.info({ jobId: job.jobId, jobDir: paths.jobDir }, "Created local job directory.");
        logger.info({ jobId: job.jobId }, "Marking job as started.");
        await markJobStarted(job.jobId);
        logger.info({ jobId: job.jobId, key: job.inputS3Key }, "Downloading input video from S3.");
        await downloadS3ObjectToFile(job.inputS3Key, paths.inputVideoPath);
        logger.info({ jobId: job.jobId, key: watermarkS3Key }, "Downloading watermark from S3.");
        await downloadS3ObjectToFile(watermarkS3Key, paths.watermarkPath);
        if (job.musicTrackId !== "none") {
            const musicKey = getMusicS3Key(job.musicTrackId);
            if (!musicKey) {
                throw new Error(`No music S3 key configured for track ${job.musicTrackId}.`);
            }
            logger.info({ jobId: job.jobId, key: musicKey }, "Downloading music track from S3.");
            await downloadS3ObjectToFile(musicKey, paths.musicPath);
        }
        logger.info({ jobId: job.jobId }, "Starting FFmpeg render.");
        const renderResult = await renderVideo({
            paths,
            captions: job.captions ?? [],
            stylePreset: job.stylePreset,
            musicTrackId: job.musicTrackId,
        });
        logger.info({
            jobId: job.jobId,
            durationSeconds: renderResult.durationSeconds,
            renderDurationSeconds: renderResult.renderDurationSeconds,
        }, "FFmpeg render completed.");
        logger.info({ jobId: job.jobId, key: job.outputS3Key }, "Uploading output video to S3.");
        await uploadFileToS3(paths.outputVideoPath, job.outputS3Key, "video/mp4");
        logger.info({ jobId: job.jobId }, "Marking job as completed in backend.");
        await markJobCompleted({
            jobId: job.jobId,
            videoId: job.videoId,
            outputS3Key: job.outputS3Key,
            durationSeconds: renderResult.durationSeconds,
            renderDurationSeconds: renderResult.renderDurationSeconds,
        });
        logger.info({ jobId: job.jobId }, "Deleting SQS message after successful completion.");
        await deleteRenderMessage(receivedMessage.receiptHandle);
    }
    catch (error) {
        const errorMessage = error instanceof Error ? error.message.slice(0, 1000) : "Unknown worker error";
        logger.error({
            jobId: job.jobId,
            videoId: job.videoId,
            error: errorMessage,
        }, "Worker job failed.");
        try {
            await markJobFailed({
                jobId: job.jobId,
                videoId: job.videoId,
                errorMessage,
            });
            logger.info({ jobId: job.jobId }, "Marked job as failed in backend.");
        }
        catch (callbackError) {
            logger.error({
                jobId: job.jobId,
                error: callbackError instanceof Error
                    ? callbackError.message
                    : "Unknown backend callback error",
            }, "Failed to notify backend of job failure.");
        }
        try {
            await deleteRenderMessage(receivedMessage.receiptHandle);
            logger.info({ jobId: job.jobId }, "Deleted SQS message after failure.");
        }
        catch (deleteError) {
            logger.error({
                jobId: job.jobId,
                error: deleteError instanceof Error
                    ? deleteError.message
                    : "Unknown SQS delete error",
            }, "Failed to delete SQS message after failure.");
        }
    }
    finally {
        await removeDirSafe(paths.jobDir);
        logger.info({ jobId: job.jobId, jobDir: paths.jobDir }, "Cleaned local job directory.");
    }
}
async function workerLoop() {
    logger.info({
        queueUrl: env.sqsRenderQueueUrl,
        bucket: env.s3Bucket,
        workerTmpDir: env.workerTmpDir,
        maxConcurrentJobs: env.maxConcurrentJobs,
    }, "Video editor worker started.");
    if (env.maxConcurrentJobs !== 1) {
        logger.warn({ maxConcurrentJobs: env.maxConcurrentJobs }, "This worker currently processes one job at a time. Additional concurrency is not enabled yet.");
    }
    while (!isShuttingDown) {
        try {
            logger.info("Polling SQS for render jobs.");
            const messages = await receiveRenderMessages();
            if (messages.length === 0) {
                continue;
            }
            for (const message of messages) {
                if (isShuttingDown) {
                    break;
                }
                isProcessing = true;
                await processJob(message);
                isProcessing = false;
            }
        }
        catch (error) {
            logger.error({
                error: error instanceof Error ? error.message : "Unknown worker loop error",
            }, "Worker loop encountered an error.");
            isProcessing = false;
            await new Promise((resolve) => setTimeout(resolve, 5000));
        }
    }
    logger.info("Worker polling stopped.");
}
function setupGracefulShutdown() {
    const handleShutdown = (signal) => {
        if (isShuttingDown) {
            return;
        }
        isShuttingDown = true;
        logger.info({ signal, isProcessing }, "Shutdown signal received.");
    };
    process.on("SIGINT", handleShutdown);
    process.on("SIGTERM", handleShutdown);
}
setupGracefulShutdown();
void workerLoop()
    .then(() => {
    logger.info("Worker exited cleanly.");
})
    .catch((error) => {
    logger.fatal({
        error: error instanceof Error ? error.message : "Unknown fatal worker error",
    }, "Worker exited with a fatal error.");
    process.exitCode = 1;
});
