export const DEADLINE_ISO = process.env.NEXT_PUBLIC_DEADLINE_ISO || "2026-10-14T23:59:59+05:30";
export const DEADLINE = new Date(DEADLINE_ISO);
export const SUBMIT_COOLDOWN_SECONDS = Number(process.env.SUBMIT_COOLDOWN_SECONDS || 20);
export const SERVER_REQUESTS = 200; // requests simulated per official evaluation
export const PREVIEW_REQUESTS = 40;
