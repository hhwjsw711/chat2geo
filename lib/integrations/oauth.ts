import crypto from "crypto";

export type OAuthProviderId = "google-drive" | "microsoft-onedrive";

export interface OAuthConfig {
  provider: OAuthProviderId;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string[];
}

export function generateOAuthState(): string {
  return crypto.randomBytes(24).toString("hex");
}

export function verifyOAuthState(
  received: string | null | undefined,
  expected: string | null | undefined
): boolean {
  if (!received || !expected) return false;
  const a = Buffer.from(received, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function getGoogleDriveOAuthConfig(origin: string): OAuthConfig | null {
  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  const redirectUri =
    process.env.GOOGLE_DRIVE_REDIRECT_URI?.trim() ||
    `${origin}/api/auth/google-drive/callback`;
  return {
    provider: "google-drive",
    clientId,
    clientSecret,
    redirectUri,
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: [
      "https://www.googleapis.com/auth/drive.file",
      "https://www.googleapis.com/auth/drive.readonly",
      "https://www.googleapis.com/auth/userinfo.email",
    ],
  };
}

export function getOneDriveOAuthConfig(origin: string): OAuthConfig | null {
  const clientId = process.env.ONEDRIVE_CLIENT_ID?.trim();
  const clientSecret = process.env.ONEDRIVE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  const tenant = process.env.ONEDRIVE_TENANT_ID?.trim() || "common";
  const redirectUri =
    process.env.ONEDRIVE_REDIRECT_URI?.trim() ||
    `${origin}/api/auth/onedrive/callback`;
  return {
    provider: "microsoft-onedrive",
    clientId,
    clientSecret,
    redirectUri,
    authorizeUrl: `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/authorize`,
    tokenUrl: `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`,
    scopes: ["Files.ReadWrite", "User.Read", "offline_access"],
  };
}

export function buildAuthorizeRedirectUrl(config: OAuthConfig, state: string): string {
  const url = new URL(config.authorizeUrl);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", config.scopes.join(" "));
  url.searchParams.set("state", state);
  if (config.provider === "google-drive") {
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "consent");
    url.searchParams.set("include_granted_scopes", "true");
  } else {
    url.searchParams.set("response_mode", "query");
  }
  return url.toString();
}

export interface OAuthTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
}

export class OAuthUpstreamError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "OAuthUpstreamError";
    this.status = status;
  }
}

/**
 * Computes cookie Max-Age with a clock-skew / latency buffer so cookies expire
 * slightly before the upstream access token rather than outliving it.
 */
export function computeAccessTokenCookieMaxAge(expiresIn?: number): number {
  const raw = Number(expiresIn);
  const seconds = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 3600;
  if (seconds <= 60) return Math.max(1, Math.floor(seconds / 2));
  return seconds - 60;
}

export async function exchangeAuthorizationCode(
  config: OAuthConfig,
  code: string
): Promise<OAuthTokenResponse> {
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    code,
    redirect_uri: config.redirectUri,
    grant_type: "authorization_code",
  });
  if (config.provider === "microsoft-onedrive") {
    body.set("scope", config.scopes.join(" "));
  }
  const res = await fetch(config.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });
  const payload = (await res.json().catch(() => ({}))) as Partial<OAuthTokenResponse> & {
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !payload.access_token) {
    throw new Error(
      payload.error_description ||
        payload.error ||
        `OAuth token exchange failed (${res.status})`
    );
  }
  return payload as OAuthTokenResponse;
}

export async function refreshOAuthAccessToken(
  config: OAuthConfig,
  refreshToken: string
): Promise<OAuthTokenResponse> {
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  if (config.provider === "microsoft-onedrive") {
    body.set("scope", config.scopes.join(" "));
  }
  const res = await fetch(config.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });
  const payload = (await res.json().catch(() => ({}))) as Partial<OAuthTokenResponse> & {
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !payload.access_token) {
    throw new Error(
      payload.error_description ||
        payload.error ||
        `OAuth token refresh failed (${res.status})`
    );
  }
  return payload as OAuthTokenResponse;
}

export async function fetchGoogleAccountEmail(accessToken: string): Promise<string | null> {
  const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => ({}))) as { email?: string };
  return data.email ?? null;
}

export async function fetchOneDriveAccountEmail(accessToken: string): Promise<string | null> {
  const res = await fetch("https://graph.microsoft.com/v1.0/me", {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => ({}))) as {
    mail?: string;
    userPrincipalName?: string;
  };
  return data.mail || data.userPrincipalName || null;
}

export interface ExternalDriveFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  modifiedAt: string;
  webUrl?: string;
}

export async function listGoogleDriveFiles(accessToken: string): Promise<ExternalDriveFile[]> {
  const query = encodeURIComponent(
    "trashed = false and (mimeType = 'application/geo+json' or mimeType = 'application/json' or mimeType = 'text/csv' or mimeType = 'image/tiff' or mimeType = 'application/pdf' or name contains '.geojson' or name contains '.tif' or name contains '.csv' or name contains '.kml')"
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&pageSize=30&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)&orderBy=modifiedTime%20desc`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    }
  );
  if (!res.ok) {
    throw new OAuthUpstreamError(`Google Drive list failed (${res.status})`, res.status);
  }
  const json = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType?: string;
      size?: string;
      modifiedTime?: string;
      webViewLink?: string;
    }>;
  };
  return (json.files ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType || "application/octet-stream",
    sizeBytes: Number(f.size ?? 0),
    modifiedAt: f.modifiedTime || new Date().toISOString(),
    webUrl: f.webViewLink,
  }));
}

export async function uploadFileToGoogleDrive(
  accessToken: string,
  params: { name: string; mimeType: string; content: string }
): Promise<ExternalDriveFile> {
  const boundary = `chat2geo_${crypto.randomBytes(8).toString("hex")}`;
  const metadata = JSON.stringify({ name: params.name, mimeType: params.mimeType });
  const multipartBody = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    metadata,
    `--${boundary}`,
    `Content-Type: ${params.mimeType}`,
    "",
    params.content,
    `--${boundary}--`,
  ].join("\r\n");

  const res = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
      cache: "no-store",
    }
  );
  if (!res.ok) {
    throw new OAuthUpstreamError(`Google Drive upload failed (${res.status})`, res.status);
  }
  const f = (await res.json()) as {
    id: string;
    name: string;
    mimeType?: string;
    size?: string;
    modifiedTime?: string;
    webViewLink?: string;
  };
  return {
    id: f.id,
    name: f.name,
    mimeType: f.mimeType || params.mimeType,
    sizeBytes: Number(f.size ?? Buffer.byteLength(params.content, "utf8")),
    modifiedAt: f.modifiedTime || new Date().toISOString(),
    webUrl: f.webViewLink,
  };
}

export async function listOneDriveFiles(accessToken: string): Promise<ExternalDriveFile[]> {
  type GraphDriveItem = {
    id: string;
    name: string;
    size?: number;
    lastModifiedDateTime?: string;
    webUrl?: string;
    file?: { mimeType?: string };
  };

  const mapItems = (items: GraphDriveItem[], prefix = ""): ExternalDriveFile[] =>
    items
      .filter((item) => Boolean(item.file))
      .map((f) => ({
        id: f.id,
        name: prefix ? `${prefix}/${f.name}` : f.name,
        mimeType: f.file?.mimeType || "application/octet-stream",
        sizeBytes: Number(f.size ?? 0),
        modifiedAt: f.lastModifiedDateTime || new Date().toISOString(),
        webUrl: f.webUrl,
      }));

  const [rootRes, folderRes, legacyFolderRes] = await Promise.all([
    fetch(
      "https://graph.microsoft.com/v1.0/me/drive/root/children?$top=30&$select=id,name,size,lastModifiedDateTime,webUrl,file",
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      }
    ),
    fetch(
      "https://graph.microsoft.com/v1.0/me/drive/root:/Chat2Geo:/children?$top=30&$select=id,name,size,lastModifiedDateTime,webUrl,file",
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      }
    ).catch(() => null),
    fetch(
      "https://graph.microsoft.com/v1.0/me/drive/root:/GeoRetina:/children?$top=30&$select=id,name,size,lastModifiedDateTime,webUrl,file",
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      }
    ).catch(() => null),
  ]);

  if (!rootRes.ok) {
    throw new OAuthUpstreamError(`OneDrive list failed (${rootRes.status})`, rootRes.status);
  }
  const rootJson = (await rootRes.json()) as { value?: GraphDriveItem[] };
  const combined = new Map<string, ExternalDriveFile>();

  if (folderRes?.ok) {
    const folderJson = (await folderRes.json().catch(() => ({}))) as { value?: GraphDriveItem[] };
    for (const item of mapItems(folderJson.value ?? [], "Chat2Geo")) {
      combined.set(item.id, item);
    }
  }
  if (legacyFolderRes?.ok) {
    const legacyJson = (await legacyFolderRes.json().catch(() => ({}))) as {
      value?: GraphDriveItem[];
    };
    for (const item of mapItems(legacyJson.value ?? [], "GeoRetina")) {
      if (!combined.has(item.id)) combined.set(item.id, item);
    }
  }
  for (const item of mapItems(rootJson.value ?? [])) {
    if (!combined.has(item.id)) combined.set(item.id, item);
  }

  return Array.from(combined.values()).sort(
    (a, b) => new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime()
  );
}

export async function uploadFileToOneDrive(
  accessToken: string,
  params: { name: string; mimeType: string; content: string }
): Promise<ExternalDriveFile> {
  const safeName = params.name.replace(/[/\\:*?"<>|]/g, "_");
  const res = await fetch(
    `https://graph.microsoft.com/v1.0/me/drive/root:/Chat2Geo/${encodeURIComponent(safeName)}:/content`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": params.mimeType,
      },
      body: params.content,
      cache: "no-store",
    }
  );
  if (!res.ok) {
    throw new OAuthUpstreamError(`OneDrive upload failed (${res.status})`, res.status);
  }
  const f = (await res.json()) as {
    id: string;
    name: string;
    size?: number;
    lastModifiedDateTime?: string;
    webUrl?: string;
    file?: { mimeType?: string };
  };
  return {
    id: f.id,
    name: f.name,
    mimeType: f.file?.mimeType || params.mimeType,
    sizeBytes: Number(f.size ?? Buffer.byteLength(params.content, "utf8")),
    modifiedAt: f.lastModifiedDateTime || new Date().toISOString(),
    webUrl: f.webUrl,
  };
}

export interface OAuthExecutionSuccess<T> {
  ok: true;
  data: T;
  refreshed?: OAuthTokenResponse;
}

export interface OAuthExecutionFailure {
  ok: false;
  status: 401 | 502;
  code?: "OAUTH_REQUIRED";
  error: string;
  refreshed?: OAuthTokenResponse;
  clearAccessToken?: boolean;
}

export async function executeWithOAuthToken<T>(params: {
  existingAccessToken?: string | null;
  refreshToken?: string | null;
  config: OAuthConfig | null;
  notConnectedMessage: string;
  fallbackErrorMessage: string;
  run: (accessToken: string) => Promise<T>;
}): Promise<OAuthExecutionSuccess<T> | OAuthExecutionFailure> {
  let accessToken = params.existingAccessToken?.trim() || null;
  let refreshed: OAuthTokenResponse | undefined;
  const refreshToken = params.refreshToken?.trim() || null;

  const tryRefresh = async (): Promise<OAuthTokenResponse | null> => {
    if (!refreshToken || !params.config) return null;
    try {
      return await refreshOAuthAccessToken(params.config, refreshToken);
    } catch {
      return null;
    }
  };

  if (!accessToken) {
    const nextToken = await tryRefresh();
    if (!nextToken) {
      return {
        ok: false,
        status: 401,
        code: "OAUTH_REQUIRED",
        error: params.notConnectedMessage,
      };
    }
    refreshed = nextToken;
    accessToken = nextToken.access_token;
  }

  try {
    const data = await params.run(accessToken);
    return { ok: true, data, refreshed };
  } catch (err) {
    if (err instanceof OAuthUpstreamError && err.status === 401 && !refreshed) {
      const nextToken = await tryRefresh();
      if (!nextToken) {
        return {
          ok: false,
          status: 401,
          code: "OAUTH_REQUIRED",
          error: params.notConnectedMessage,
          clearAccessToken: true,
        };
      }
      refreshed = nextToken;
      try {
        const data = await params.run(nextToken.access_token);
        return { ok: true, data, refreshed };
      } catch (retryErr) {
        return {
          ok: false,
          status: 502,
          error: retryErr instanceof Error ? retryErr.message : params.fallbackErrorMessage,
          refreshed,
        };
      }
    }

    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : params.fallbackErrorMessage,
      refreshed,
    };
  }
}
