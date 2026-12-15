import { createHash } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { renderEmailArtwork, type EmailArtworkSnapshot } from "@/lib/email-artwork";
import { emailArtworkKinds } from "@/lib/email-artwork-options";
import type { Reminder } from "./email-reminder-message";
import sharp from "sharp";
import { artworkFileName } from "./email-artwork-size.js";

// The pictures in a reminder email, rendered before it is sent and stored where the email can point at them. Sending is src/lib/email-reminders.ts.

const EMAIL_ARTWORK_BUCKET = "email-artwork";
const EMAIL_ARTWORK_RENDER_VERSION = 1;

/** Render each reminder image before delivery and point emails at immutable
 * public Storage objects. Keep dynamic URLs as a safe fallback while the
 * bucket or additive manifest column is being deployed. */
export async function prepareEmailArtworkUrls(reminder: Reminder): Promise<Record<string, string> | undefined> {
  const snapshot = reminder.recap_snapshot as EmailArtworkSnapshot | null | undefined;
  const kinds = emailArtworkKinds(reminder.category, snapshot);
  if (!snapshot || !kinds.length) return undefined;

  const density = reminder.imageOptions?.density ?? "compact";
  const fingerprint = createHash("sha256")
    .update(JSON.stringify({ version: EMAIL_ARTWORK_RENDER_VERSION, snapshot, kinds, density }))
    .digest("hex");
  const manifestResult = await supabaseAdmin.from("push_reminders").select("artwork_assets").eq("id", reminder.id).maybeSingle();
  if (manifestResult.error || !manifestResult.data) {
    console.warn("Static email artwork manifest is unavailable; using the image route.", { code: manifestResult.error?.code ?? "missing-reminder" });
    return undefined;
  }

  const savedManifest = manifestResult.data.artwork_assets;
  const manifest = savedManifest && typeof savedManifest === "object" && !Array.isArray(savedManifest)
    ? savedManifest as Record<string, Record<string, string>>
    : {};
  const savedPaths = manifest[fingerprint] && typeof manifest[fingerprint] === "object" ? manifest[fingerprint] : {};
  const paths: Record<string, string> = { ...savedPaths };
  const imageUrls: Record<string, string> = {};
  let uploadedAny = false;
  const warming: Promise<unknown>[] = [];

  for (const kind of kinds) {
    if (typeof paths[kind] === "string") {
      imageUrls[kind] = supabaseAdmin.storage.from(EMAIL_ARTWORK_BUCKET).getPublicUrl(paths[kind]).data.publicUrl;
      continue;
    }

    try {
      const rendered = await renderEmailArtwork(snapshot, kind, { density });
      const image = Buffer.from(await rendered.arrayBuffer());
      const { width, height } = await sharp(image).metadata();
      const objectPath = `v${EMAIL_ARTWORK_RENDER_VERSION}/${fingerprint}/${width && height ? artworkFileName(kind, width, height) : `${kind}.png`}`;
      const { error } = await supabaseAdmin.storage.from(EMAIL_ARTWORK_BUCKET).upload(objectPath, image, {
        cacheControl: "31536000",
        contentType: "image/png",
        upsert: true,
      });
      if (error) {
        console.warn("Static email artwork upload failed; using the image route for this image.", { kind, code: error.statusCode ?? "storage-error" });
        continue;
      }
      paths[kind] = objectPath;
      uploadedAny = true;
      imageUrls[kind] = supabaseAdmin.storage.from(EMAIL_ARTWORK_BUCKET).getPublicUrl(objectPath).data.publicUrl;
      // Ask for the new picture once, so the file host has it ready to hand out before the first reader opens the email (a brand-new file is
      // otherwise fetched from storage on that first open). A miss here changes nothing.
      warming.push(fetch(imageUrls[kind], { cache: "no-store", signal: AbortSignal.timeout(4_000) }).then((response) => response.arrayBuffer()).catch(() => null));
    } catch (error) {
      console.warn("Static email artwork rendering failed; using the image route for this image.", { kind, message: error instanceof Error ? error.message : "render-error" });
    }
  }

  await Promise.allSettled(warming);
  if (uploadedAny) {
    const { error } = await supabaseAdmin.from("push_reminders").update({ artwork_assets: { [fingerprint]: paths } }).eq("id", reminder.id);
    if (error) console.warn("Static email artwork was uploaded but its retry manifest could not be saved.", { code: error.code ?? "database-error" });
  }

  return Object.keys(imageUrls).length ? imageUrls : undefined;
}
