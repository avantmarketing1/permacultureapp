/**
 * Zero-dependency AWS SES v2 Raw MIME email sender using Cloudflare Workers Web Crypto API (SigV4).
 */

export interface SesCredentials {
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
}

export interface SendEmailOptions {
  fromEmail: string;
  fromName?: string;
  toEmail: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(data: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(data));
  return toHex(digest);
}

async function hmacSha256(key: ArrayBuffer | Uint8Array, message: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key instanceof Uint8Array ? (key as unknown as BufferSource) : key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", cryptoKey, enc.encode(message));
}

function formatAddress(email: string, name?: string): string {
  const cleanName = (name ?? "").replace(/[\r\n"]/g, "").trim();
  if (!cleanName) return email;
  return `${cleanName} <${email}>`;
}

function toBase64Utf8(str: string): string {
  const bytes = enc.encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function wrapBase64(str: string): string {
  return toBase64Utf8(str).replace(/(.{76})/g, "$1\r\n");
}

function buildRawMime(opts: SendEmailOptions): string {
  const boundary = `canopy_${crypto.randomUUID().replace(/-/g, "")}`;
  const domain = opts.fromEmail.split("@")[1] || "fieldtoforestfarm.com.au";
  const headers: Record<string, string> = {
    Date: new Date().toUTCString(),
    From: formatAddress(opts.fromEmail, opts.fromName),
    To: opts.toEmail,
    "Reply-To": opts.replyTo || opts.fromEmail,
    Subject: opts.subject.replace(/[\r\n]/g, ""),
    "Message-ID": `<${crypto.randomUUID().replace(/-/g, "")}@${domain}>`,
    "MIME-Version": "1.0",
    "Content-Type": `multipart/alternative; boundary="${boundary}"`,
  };

  const head = Object.entries(headers)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\r\n");

  return (
    `${head}\r\n\r\n` +
    `--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrapBase64(opts.text)}\r\n\r\n` +
    `--${boundary}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrapBase64(opts.html)}\r\n\r\n` +
    `--${boundary}--\r\n`
  );
}

export async function sendEmailViaSes(creds: SesCredentials, opts: SendEmailOptions): Promise<{ messageId: string }> {
  const rawBase64 = toBase64Utf8(buildRawMime(opts));
  const payload = JSON.stringify({
    FromEmailAddress: formatAddress(opts.fromEmail, opts.fromName),
    Destination: { ToAddresses: [opts.toEmail] },
    Content: { Raw: { Data: rawBase64 } },
  });

  const region = creds.region || "ap-southeast-2";
  const host = `email.${region}.amazonaws.com`;
  const path = "/v2/email/outbound-emails";
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = await sha256Hex(payload);

  const canonicalHeaders =
    `content-type:application/json\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = ["POST", path, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const credentialScope = `${dateStamp}/${region}/ses/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, credentialScope, await sha256Hex(canonicalRequest)].join("\n");

  const kDate = await hmacSha256(enc.encode(`AWS4${creds.secretAccessKey}`), dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, "ses");
  const kSigning = await hmacSha256(kService, "aws4_request");
  const signature = toHex(await hmacSha256(kSigning, stringToSign));

  const res = await fetch(`https://${host}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Amz-Date": amzDate,
      "X-Amz-Content-Sha256": payloadHash,
      Authorization: `AWS4-HMAC-SHA256 Credential=${creds.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
    body: payload,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`AWS SES HTTP ${res.status}: ${errText.slice(0, 220)}`);
  }

  const data = (await res.json().catch(() => ({}))) as { MessageId?: string };
  return { messageId: data.MessageId ?? "" };
}
