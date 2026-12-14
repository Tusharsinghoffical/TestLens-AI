import { createClient } from "@/lib/supabase/client";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const allowedTypes = new Set([
  "application/json",
  "application/pdf",
  "text/csv",
  "text/plain",
  "image/jpeg",
  "image/png",
]);

export async function uploadWorkspaceFile(workspaceId: string, file: File) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(workspaceId)) throw new Error("Invalid workspace.");
  if (file.size === 0 || file.size > MAX_FILE_SIZE) throw new Error("File must be between 1 byte and 10 MB.");
  if (!allowedTypes.has(file.type)) throw new Error("This file type is not supported.");

  const path = `${workspaceId}/${crypto.randomUUID()}`;
  const { data, error } = await createClient()
    .storage
    .from("workspace-files")
    .upload(path, file, { contentType: file.type, upsert: false });

  if (error) throw new Error("File could not be uploaded.");
  return data.path;
}

export async function createWorkspaceFileUrl(path: string) {
  const { data, error } = await createClient()
    .storage
    .from("workspace-files")
    .createSignedUrl(path, 60);

  if (error) throw new Error("File could not be accessed.");
  return data.signedUrl;
}
