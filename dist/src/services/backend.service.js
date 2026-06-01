import axios, { AxiosError } from "axios";
import { env } from "../config/env.js";
const backendClient = axios.create({
    baseURL: env.backendInternalUrl,
    timeout: 30000,
    headers: {
        "x-internal-api-secret": env.internalApiSecret,
        "content-type": "application/json",
    },
});
function formatBackendError(prefix, error) {
    if (error instanceof AxiosError) {
        const status = error.response?.status;
        const data = error.response?.data;
        return new Error(`${prefix}: backend responded with ${status ?? "unknown"}${data ? ` ${JSON.stringify(data)}` : ""}`);
    }
    return new Error(`${prefix}: ${error instanceof Error ? error.message : "Unknown backend error"}`);
}
export async function markJobStarted(jobId) {
    try {
        await backendClient.post(`/render-jobs/${jobId}/started`);
    }
    catch (error) {
        throw formatBackendError(`Failed to mark job ${jobId} as started`, error);
    }
}
export async function markJobCompleted(input) {
    try {
        await backendClient.post(`/render-jobs/${input.jobId}/completed`, {
            videoId: input.videoId,
            outputS3Key: input.outputS3Key,
            durationSeconds: input.durationSeconds,
            renderDurationSeconds: input.renderDurationSeconds,
        });
    }
    catch (error) {
        throw formatBackendError(`Failed to mark job ${input.jobId} as completed`, error);
    }
}
export async function markJobFailed(input) {
    try {
        await backendClient.post(`/render-jobs/${input.jobId}/failed`, {
            videoId: input.videoId,
            errorMessage: input.errorMessage,
        });
    }
    catch (error) {
        throw formatBackendError(`Failed to mark job ${input.jobId} as failed`, error);
    }
}
