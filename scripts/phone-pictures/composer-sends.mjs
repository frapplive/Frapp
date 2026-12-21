/**
 * The composer's own writes in the phone picture check (#8381), answered by
 * the replay server without a recording. The walk sends a message, then
 * photos (Paul, 2026-12-21: an empty box stayed two lines tall after a send,
 * and the box went under the keyboard after a send with photos), and a
 * recording can't answer either: each upload asks for its own object, and a
 * recorded send would answer with the recording's message, not the walk's.
 *
 * - `POST /v1/channels/{id}/upload-url` mints a ticket whose upload URLs
 *   point back at this server's Supabase side.
 * - A `PUT` to one of those URLs is kept, and a `GET` of its signed download
 *   URL serves it back, so the sent photos draw.
 * - `POST /v1/channels/{id}/messages` answers with the message it was sent,
 *   written as the server writes one, at the recording's time.
 * - `GET /v1/channels/{id}/messages/attachments` answers for those messages.
 *
 * It answers nothing it didn't make, so a request it doesn't know falls
 * through to the recordings.
 */

const BUCKET = "chat-attachments";
const WALK = "walk/";

/** Uploaded objects by storage path. */
const objects = new Map();
/** Sent messages' attachments by message id. */
const sentAttachments = new Map();
let minted = 0;
let sent = 0;

const idOf = (prefix, n) =>
  `00000000-0000-4000-${prefix}-${String(n).padStart(12, "0")}`;

function claimsOf(authorization) {
  try {
    const token = authorization.replace(/^Bearer /, "");
    return JSON.parse(
      Buffer.from(token.split(".")[1], "base64url").toString("utf8"),
    );
  } catch {
    return {};
  }
}

/**
 * The request's answer: `{ status, json }` or `{ status, bytes, contentType }`,
 * or null for one it leaves to the recordings.
 *
 * `template` is a recorded message (every field a message carries), and
 * `at` is the recording's time.
 */
export function composerSend({
  backend,
  method,
  url,
  headers,
  body,
  supabasePort,
  template,
  at,
}) {
  const u = new URL(url, "http://replay");
  const host = (headers.host ?? "127.0.0.1").replace(/:\d+$/, "");
  const storage = `http://${host}:${supabasePort}/storage/v1/object`;
  if (backend === "api" && method === "POST") {
    const mint = u.pathname.match(/^\/v1\/channels\/([^/]+)\/upload-url$/);
    if (mint) {
      const n = ++minted;
      const path = `${WALK}${mint[1]}/photo-${n}.jpg`;
      const preview = `${WALK}${mint[1]}/photo-${n}-preview.jpg`;
      return {
        status: 201,
        json: {
          upload_url: `${storage}/upload/sign/${BUCKET}/${path}?token=walk`,
          storage_path: path,
          message_id: idOf("9000", n),
          preview_upload_url: `${storage}/upload/sign/${BUCKET}/${preview}?token=walk`,
          preview_storage_path: preview,
        },
      };
    }
    const send = u.pathname.match(/^\/v1\/channels\/([^/]+)\/messages$/);
    if (send && template) {
      const dto = JSON.parse(body.toString("utf8") || "{}");
      const id = idOf("8000", ++sent);
      const files = Array.isArray(dto.attachments) ? dto.attachments : [];
      sentAttachments.set(
        id,
        files.map((file, i) => ({
          id: idOf("7000", sent * 100 + i),
          message_id: id,
          channel_id: send[1],
          bucket: BUCKET,
          storage_path: file.storage_path,
          filename: file.filename,
          content_type: file.content_type ?? null,
          byte_size: file.byte_size ?? null,
          width: file.width ?? null,
          height: file.height ?? null,
          thumbhash: file.thumbhash ?? null,
          preview_storage_path: file.preview_storage_path ?? null,
          duration_seconds: null,
          external_url: null,
          created_at: at,
          download_url: `${storage}/sign/${BUCKET}/${file.storage_path}?token=walk`,
          preview_url: file.preview_storage_path
            ? `${storage}/sign/${BUCKET}/${file.preview_storage_path}?token=walk`
            : null,
        })),
      );
      const message = {
        ...template,
        id,
        channel_id: send[1],
        sender_id:
          claimsOf(headers.authorization ?? "").sub ?? template.sender_id,
        content: dto.content ?? "",
        kind: dto.kind ?? "text",
        payload: dto.payload ?? null,
        client_message_id: dto.client_message_id ?? null,
        reply_to_id: dto.reply_to_id ?? null,
        thread_root_id: dto.thread_root_id ?? null,
        metadata: {
          ...(dto.metadata ?? {}),
          ...(files.length ? { attachment_count: files.length } : {}),
        },
        mentions: [],
        created_at: at,
      };
      return { status: 201, json: { message, deduplicated: false } };
    }
  }
  if (
    backend === "api" &&
    method === "GET" &&
    /^\/v1\/channels\/[^/]+\/messages\/attachments$/.test(u.pathname)
  ) {
    const ids = u.searchParams
      .getAll("message_ids")
      .flatMap((v) => v.split(","));
    if (ids.length === 0 || !ids.every((id) => sentAttachments.has(id)))
      return null;
    return {
      status: 200,
      json: Object.fromEntries(ids.map((id) => [id, sentAttachments.get(id)])),
    };
  }
  if (backend === "supabase") {
    const put = u.pathname.match(
      new RegExp(`^/storage/v1/object/upload/sign/${BUCKET}/(${WALK}.+)$`),
    );
    if (put && method === "PUT") {
      objects.set(put[1], {
        bytes: body,
        contentType: headers["content-type"] ?? "image/jpeg",
      });
      return { status: 200, json: { Key: `${BUCKET}/${put[1]}` } };
    }
    const get = u.pathname.match(
      new RegExp(`^/storage/v1/object/sign/${BUCKET}/(${WALK}.+)$`),
    );
    if (get && method === "GET" && objects.has(get[1])) {
      const { bytes, contentType } = objects.get(get[1]);
      return { status: 200, bytes, contentType };
    }
  }
  return null;
}
