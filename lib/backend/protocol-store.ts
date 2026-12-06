import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB

export interface ChatTurnRecord {
  id: string;
  requestId: string;
  chatId: string;
  userId: string;
  status: "streaming" | "completed" | "cancelled" | "failed";
  eventsToken: string;
  conversationVersion: number;
  finalMessageId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MessageVersionRecord {
  id: string;
  chatId: string;
  messageId: string;
  userId: string;
  version: number;
  content: string;
  createdAt: string;
}

export interface JobConfirmationRecord {
  jobId: string;
  userId: string;
  status: "pending" | "confirmed" | "rejected" | "replaced";
  summary: string;
  params: Record<string, unknown>;
  replacementJobId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UploadGrantRecord {
  id: string;
  userId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  status: "pending" | "uploaded" | "finalized";
  grantToken: string;
  contentText?: string | null;
  dataBase64?: string | null;
  createdAt: string;
  finalizedAt?: string | null;
}

export interface ProjectShareRecord {
  id: string;
  projectId: string;
  projectName: string;
  ownerUserId: string;
  ownerEmail: string;
  recipientEmail: string;
  permission: "viewer" | "editor";
  status: "pending" | "accepted" | "revoked";
  createdAt: string;
  updatedAt: string;
}

interface ProtocolStoreData {
  turns: ChatTurnRecord[];
  messageVersions: MessageVersionRecord[];
  jobConfirmations: JobConfirmationRecord[];
  uploadGrants: UploadGrantRecord[];
  projectShares: ProjectShareRecord[];
  chatViewedAt: Record<string, string>;
  paddleCustomers: Record<string, string>;
  processedPaddleEventIds: string[];
}

const EMPTY_DATA: ProtocolStoreData = {
  turns: [],
  messageVersions: [],
  jobConfirmations: [],
  uploadGrants: [],
  projectShares: [],
  chatViewedAt: {},
  paddleCustomers: {},
  processedPaddleEventIds: [],
};

let cachedDir: string | null = null;
let cachedData: ProtocolStoreData | null = null;

function resolveProtocolDir(): string {
  return process.env.CHAT2GEO_DATA_DIR || path.join(process.cwd(), ".chat2geo-data");
}

function resolveStoreFile(): string {
  const dir = resolveProtocolDir();
  try {
    if (!fs.existsSync(/* turbopackIgnore: true */ dir)) {
      fs.mkdirSync(/* turbopackIgnore: true */ dir, { recursive: true });
    }
    return path.join(/* turbopackIgnore: true */ dir, "protocol-store.json");
  } catch {
    const tmpDir = path.join(os.tmpdir(), "chat2geo-data");
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
    return path.join(tmpDir, "protocol-store.json");
  }
}

function readStore(): ProtocolStoreData {
  const dir = resolveProtocolDir();
  if (cachedData && cachedDir === dir) return cachedData;
  cachedDir = dir;
  const file = resolveStoreFile();
  try {
    if (fs.existsSync(/* turbopackIgnore: true */ file)) {
      const parsed = JSON.parse(
        fs.readFileSync(/* turbopackIgnore: true */ file, "utf8")
      ) as Partial<ProtocolStoreData>;
      cachedData = {
        turns: Array.isArray(parsed.turns) ? parsed.turns : [],
        messageVersions: Array.isArray(parsed.messageVersions) ? parsed.messageVersions : [],
        jobConfirmations: Array.isArray(parsed.jobConfirmations) ? parsed.jobConfirmations : [],
        uploadGrants: Array.isArray(parsed.uploadGrants) ? parsed.uploadGrants : [],
        projectShares: Array.isArray(parsed.projectShares) ? parsed.projectShares : [],
        chatViewedAt: parsed.chatViewedAt && typeof parsed.chatViewedAt === "object" ? parsed.chatViewedAt : {},
        paddleCustomers: parsed.paddleCustomers && typeof parsed.paddleCustomers === "object" ? parsed.paddleCustomers : {},
        processedPaddleEventIds: Array.isArray(parsed.processedPaddleEventIds)
          ? parsed.processedPaddleEventIds.filter((id): id is string => typeof id === "string")
          : [],
      };
      return cachedData;
    }
  } catch {
    // fall through to clean empty state
  }
  cachedData = structuredClone(EMPTY_DATA);
  return cachedData;
}

function writeStore(data: ProtocolStoreData): void {
  cachedData = data;
  try {
    const file = resolveStoreFile();
    fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
  } catch {
    // ignore ephemeral read-only fs errors
  }
}

export function createChatTurn(params: {
  chatId: string;
  userId: string;
  requestId?: string;
  status?: ChatTurnRecord["status"];
  finalMessageId?: string | null;
}): ChatTurnRecord {
  const data = readStore();
  const existingForChat = data.turns.filter(
    (t) => t.chatId === params.chatId && t.userId === params.userId
  );
  const now = new Date().toISOString();
  const record: ChatTurnRecord = {
    id: crypto.randomUUID(),
    requestId: params.requestId || crypto.randomUUID(),
    chatId: params.chatId,
    userId: params.userId,
    status: params.status ?? "streaming",
    eventsToken: `v1e.${crypto.randomBytes(24).toString("base64url")}`,
    conversationVersion: existingForChat.length + 1,
    finalMessageId: params.finalMessageId ?? null,
    createdAt: now,
    updatedAt: now,
  };
  data.turns.unshift(record);
  writeStore(data);
  return record;
}

export function listChatTurns(userId: string, chatId: string): ChatTurnRecord[] {
  return readStore().turns.filter((t) => t.userId === userId && t.chatId === chatId);
}

export function getChatTurn(userId: string, chatId: string, turnId: string): ChatTurnRecord | null {
  return (
    readStore().turns.find(
      (t) => t.userId === userId && t.chatId === chatId && t.id === turnId
    ) ?? null
  );
}

export function getActiveChatTurn(userId: string, chatId: string): ChatTurnRecord | null {
  return (
    readStore().turns.find(
      (t) => t.userId === userId && t.chatId === chatId && t.status === "streaming"
    ) ?? null
  );
}

export function getChatTurnByRequestId(userId: string, requestId: string): ChatTurnRecord | null {
  return (
    readStore().turns.find(
      (t) => t.userId === userId && (t.requestId === requestId || t.id === requestId)
    ) ?? null
  );
}

export function updateChatTurnStatus(
  userId: string,
  turnOrRequestId: string,
  status: ChatTurnRecord["status"],
  finalMessageId?: string | null
): ChatTurnRecord | null {
  const data = readStore();
  const found = data.turns.find(
    (t) => t.userId === userId && (t.id === turnOrRequestId || t.requestId === turnOrRequestId)
  );
  if (!found) return null;
  found.status = status;
  if (finalMessageId !== undefined) found.finalMessageId = finalMessageId;
  found.updatedAt = new Date().toISOString();
  writeStore(data);
  return found;
}

export function listMessageVersions(
  userId: string,
  chatId: string,
  messageId: string
): MessageVersionRecord[] {
  return readStore()
    .messageVersions.filter(
      (v) => v.userId === userId && v.chatId === chatId && v.messageId === messageId
    )
    .sort((a, b) => a.version - b.version);
}

export function createMessageVersion(params: {
  userId: string;
  chatId: string;
  messageId: string;
  content: string;
}): MessageVersionRecord {
  const data = readStore();
  const existing = data.messageVersions.filter(
    (v) =>
      v.userId === params.userId &&
      v.chatId === params.chatId &&
      v.messageId === params.messageId
  );
  const record: MessageVersionRecord = {
    id: crypto.randomUUID(),
    chatId: params.chatId,
    messageId: params.messageId,
    userId: params.userId,
    version: existing.length + 1,
    content: params.content,
    createdAt: new Date().toISOString(),
  };
  data.messageVersions.push(record);
  writeStore(data);
  return record;
}

export function getJobConfirmation(userId: string, jobId: string): JobConfirmationRecord | null {
  return (
    readStore().jobConfirmations.find((c) => c.userId === userId && c.jobId === jobId) ?? null
  );
}

export function upsertJobConfirmation(params: {
  userId: string;
  jobId: string;
  status: JobConfirmationRecord["status"];
  summary?: string;
  params?: Record<string, unknown>;
  replacementJobId?: string | null;
}): JobConfirmationRecord {
  const data = readStore();
  const now = new Date().toISOString();
  const existing = data.jobConfirmations.find(
    (c) => c.userId === params.userId && c.jobId === params.jobId
  );
  if (existing) {
    existing.status = params.status;
    if (params.summary !== undefined) existing.summary = params.summary;
    if (params.params !== undefined) existing.params = params.params;
    if (params.replacementJobId !== undefined) existing.replacementJobId = params.replacementJobId;
    existing.updatedAt = now;
    writeStore(data);
    return existing;
  }
  const record: JobConfirmationRecord = {
    jobId: params.jobId,
    userId: params.userId,
    status: params.status,
    summary: params.summary ?? "Confirmation recorded",
    params: params.params ?? {},
    replacementJobId: params.replacementJobId ?? null,
    createdAt: now,
    updatedAt: now,
  };
  data.jobConfirmations.unshift(record);
  writeStore(data);
  return record;
}

export function createUploadGrant(params: {
  userId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}): UploadGrantRecord {
  const data = readStore();
  const record: UploadGrantRecord = {
    id: crypto.randomUUID(),
    userId: params.userId,
    fileName: params.fileName,
    contentType: params.contentType,
    sizeBytes: params.sizeBytes,
    status: "pending",
    grantToken: `up_${crypto.randomBytes(24).toString("base64url")}`,
    createdAt: new Date().toISOString(),
  };
  data.uploadGrants.unshift(record);
  writeStore(data);
  return record;
}

export function getUploadGrant(userId: string, uploadId: string): UploadGrantRecord | null {
  return readStore().uploadGrants.find((u) => u.userId === userId && u.id === uploadId) ?? null;
}

export function listUploadGrants(userId: string): UploadGrantRecord[] {
  return readStore().uploadGrants.filter((u) => u.userId === userId);
}

export function storeUploadGrantPayload(
  userId: string,
  uploadId: string,
  payload: { dataBase64?: string; contentText?: string; sizeBytes?: number }
): UploadGrantRecord | null {
  const data = readStore();
  const found = data.uploadGrants.find((u) => u.userId === userId && u.id === uploadId);
  if (!found) return null;
  if (payload.dataBase64 !== undefined) found.dataBase64 = payload.dataBase64;
  if (payload.contentText !== undefined) found.contentText = payload.contentText;
  if (payload.sizeBytes !== undefined) found.sizeBytes = payload.sizeBytes;
  found.status = "uploaded";
  writeStore(data);
  return found;
}

export function finalizeUploadGrant(userId: string, uploadId: string): UploadGrantRecord | null {
  const data = readStore();
  const found = data.uploadGrants.find((u) => u.userId === userId && u.id === uploadId);
  if (!found) return null;
  found.status = "finalized";
  found.finalizedAt = new Date().toISOString();
  writeStore(data);
  return found;
}

export function deleteUploadGrant(userId: string, uploadId: string): boolean {
  const data = readStore();
  const before = data.uploadGrants.length;
  data.uploadGrants = data.uploadGrants.filter(
    (u) => !(u.userId === userId && u.id === uploadId)
  );
  if (data.uploadGrants.length !== before) {
    writeStore(data);
    return true;
  }
  return false;
}

export function listOutgoingProjectShares(userId: string): ProjectShareRecord[] {
  return readStore().projectShares.filter((s) => s.ownerUserId === userId && s.status !== "revoked");
}

export function listIncomingProjectShares(email: string): ProjectShareRecord[] {
  const normalized = email.trim().toLowerCase();
  return readStore().projectShares.filter(
    (s) => s.recipientEmail.toLowerCase() === normalized && s.status !== "revoked"
  );
}

export function createProjectShare(params: {
  projectId: string;
  projectName: string;
  ownerUserId: string;
  ownerEmail: string;
  recipientEmail: string;
  permission?: "viewer" | "editor";
}): ProjectShareRecord {
  const data = readStore();
  const now = new Date().toISOString();
  const record: ProjectShareRecord = {
    id: crypto.randomUUID(),
    projectId: params.projectId,
    projectName: params.projectName,
    ownerUserId: params.ownerUserId,
    ownerEmail: params.ownerEmail,
    recipientEmail: params.recipientEmail.trim().toLowerCase(),
    permission: params.permission ?? "viewer",
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };
  data.projectShares.unshift(record);
  writeStore(data);
  return record;
}

export function updateProjectShareStatus(
  shareId: string,
  status: ProjectShareRecord["status"],
  actorUserId: string,
  actorEmail: string
): ProjectShareRecord | null {
  const data = readStore();
  const found = data.projectShares.find((s) => s.id === shareId);
  if (!found) return null;
  const isOwner = found.ownerUserId === actorUserId;
  const isRecipient = found.recipientEmail.toLowerCase() === actorEmail.trim().toLowerCase();
  if (!isOwner && !isRecipient) return null;
  found.status = status;
  found.updatedAt = new Date().toISOString();
  writeStore(data);
  return found;
}

export function markChatViewed(userId: string, chatId: string): string {
  const data = readStore();
  const viewedAt = new Date().toISOString();
  data.chatViewedAt[`${userId}:${chatId}`] = viewedAt;
  writeStore(data);
  return viewedAt;
}

export function setPaddleCustomerId(userId: string, customerId: string): void {
  const data = readStore();
  data.paddleCustomers[userId] = customerId;
  writeStore(data);
}

export function getPaddleCustomerId(userId: string): string | null {
  return readStore().paddleCustomers[userId] ?? null;
}

export function hasProcessedPaddleEvent(eventId: string): boolean {
  if (!eventId) return false;
  return readStore().processedPaddleEventIds.includes(eventId);
}

/**
 * Synchronously claims a Paddle webhook event_id before any async work runs,
 * preventing concurrent deliveries of the same event from racing across awaits.
 * Returns true if this caller claimed the event, false if already claimed/processed.
 */
export function claimPaddleEvent(eventId: string): boolean {
  if (!eventId) return true;
  const data = readStore();
  if (data.processedPaddleEventIds.includes(eventId)) return false;
  data.processedPaddleEventIds.push(eventId);
  if (data.processedPaddleEventIds.length > 500) {
    data.processedPaddleEventIds = data.processedPaddleEventIds.slice(-500);
  }
  writeStore(data);
  return true;
}

export function releasePaddleEvent(eventId: string): void {
  if (!eventId) return;
  const data = readStore();
  const idx = data.processedPaddleEventIds.indexOf(eventId);
  if (idx === -1) return;
  data.processedPaddleEventIds.splice(idx, 1);
  writeStore(data);
}

export function markPaddleEventProcessed(eventId: string): void {
  claimPaddleEvent(eventId);
}
