import { createClient } from "@/lib/supabase/client";

// Uploads into the private `driver-documents` bucket under the driver's
// own uid folder (required by the storage RLS policies in
// migration_002_kyc_and_tracking.sql). Returns the storage path to save
// on the driver_profiles row — not a public URL, since the bucket is
// private; generate a signed URL on demand when an admin needs to view it.
export async function uploadDriverDocument(userId: string, file: File, label: "ghana-card" | "license") {
  const supabase = createClient();
  const ext = file.name.split(".").pop();
  const path = `${userId}/${label}-${Date.now()}.${ext}`;

  const { error } = await supabase.storage.from("driver-documents").upload(path, file, {
    cacheControl: "3600",
    upsert: false,
  });
  if (error) throw error;
  return path;
}
