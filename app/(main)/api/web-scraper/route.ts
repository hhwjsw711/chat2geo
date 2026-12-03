import dns from "dns/promises";
import net from "net";
import { NextResponse } from "next/server";
import * as cheerio from "cheerio";
import { resolveRequestContext } from "@/lib/backend/auth";

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB

function isPrivateOrReservedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split(".").map((p) => Number(p));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10/8, loopback
    if (a === 169 && b === 254) return true; // link-local / cloud metadata 169.254.169.254
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (
      lower === "::1" ||
      lower === "::" ||
      lower.startsWith("fe80:") ||
      lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("::ffff:")
    ) {
      return true;
    }
    return false;
  }
  return true;
}

async function assertSafePublicHttpsUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid URL");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Only https:// URLs are permitted");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Credentials in URL are not permitted");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    throw new Error("Internal hostnames are not permitted");
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error("Private or reserved IP addresses are not permitted");
    }
    return parsed;
  }

  const addresses = await dns.lookup(host, { all: true });
  if (!addresses.length) {
    throw new Error("Unable to resolve host");
  }
  for (const entry of addresses) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new Error("Host resolves to a private or reserved IP address");
    }
  }
  return parsed;
}

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const rawUrl = searchParams.get("url");
  if (!rawUrl) {
    return NextResponse.json(
      { error: "URL parameter is required" },
      { status: 400 }
    );
  }

  let targetUrl: URL;
  try {
    targetUrl = await assertSafePublicHttpsUrl(rawUrl);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Disallowed URL" },
      { status: 400 }
    );
  }

  try {
    const response = await fetch(targetUrl.toString(), {
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: {
        "User-Agent": "Chat2Geo-Bot/2.0",
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
      },
    });

    if (response.status >= 300 && response.status < 400) {
      return NextResponse.json(
        { error: "Redirects are not followed for security reasons" },
        { status: 400 }
      );
    }

    if (!response.ok) {
      return NextResponse.json(
        { error: `Upstream returned status ${response.status}` },
        { status: 502 }
      );
    }

    const contentLength = Number(response.headers.get("content-length") || "0");
    if (contentLength > MAX_RESPONSE_BYTES) {
      return NextResponse.json(
        { error: "Upstream response exceeds maximum allowed size" },
        { status: 413 }
      );
    }

    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > MAX_RESPONSE_BYTES) {
      return NextResponse.json(
        { error: "Upstream response exceeds maximum allowed size" },
        { status: 413 }
      );
    }

    const html = new TextDecoder("utf-8").decode(buffer);
    const $ = cheerio.load(html);

    const content = {
      title: $("title").text().trim(),
      codeSnippets: [] as Array<{
        language?: string;
        code: string;
        context?: string;
      }>,
    };

    $("pre, code").each((_, element) => {
      const $el = $(element);
      const code = $el.text().trim();
      if (!code) return;
      const language = $el.attr("class")?.match(/language-(\w+)/)?.[1];
      const context = $el
        .closest("section")
        .find("h1, h2, h3, h4, h5, h6")
        .first()
        .text()
        .trim();

      if (!content.codeSnippets.some((snippet) => snippet.code === code)) {
        content.codeSnippets.push({
          language,
          code,
          context: context || undefined,
        });
      }
    });

    return NextResponse.json({
      success: true,
      data: content,
    });
  } catch (error) {
    console.error("[web-scraper] error:", error);
    return NextResponse.json(
      { error: "Failed to fetch target webpage" },
      { status: 502 }
    );
  }
}
