"use client";

import { Clock, ShieldCheck, TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { deleteJson, putFile } from "@/features/auth/api-client";
import type { OwnerPhoto } from "@/lib/profile/types";
import { PhotoPicker } from "./photo-picker";

const statusBadge: Record<OwnerPhoto["moderationStatus"], ReactNode> = {
  PENDING: (
    <Badge tone="warning" icon={<Clock />}>
      Waiting for review — only you can see it for now
    </Badge>
  ),
  APPROVED: (
    <Badge tone="success" icon={<ShieldCheck />}>
      Visible to others
    </Badge>
  ),
  REJECTED: (
    <Badge tone="danger" icon={<TriangleAlert />}>
      Not approved — please choose another photo
    </Badge>
  ),
};

/**
 * Photo management on the edit page. Uploads and removals take effect immediately (they
 * have their own endpoint), independent of the text form's Save button.
 */
export function PhotoManager({
  photo,
  onChange,
}: {
  photo: OwnerPhoto | null;
  onChange: (photo: OwnerPhoto | null) => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  async function upload(file: File) {
    setError(null);
    setBusy("upload");
    const result = await putFile<{ photo: OwnerPhoto }>("/api/profile/me/photo", file);
    setBusy(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onChange(result.data.photo);
    toast({
      title: photo ? "Photo replaced" : "Photo added",
      description: "Others will see it once it has been reviewed.",
      tone: "success",
    });
  }

  async function remove() {
    setConfirmRemove(false);
    setError(null);
    setBusy("remove");
    const result = await deleteJson<{ removed: boolean }>("/api/profile/me/photo");
    setBusy(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onChange(null);
    toast({ title: "Photo removed", tone: "success" });
  }

  return (
    <>
      <PhotoPicker
        previewUrl={photo?.url ?? null}
        onSelect={(file) => void upload(file)}
        onRemove={() => setConfirmRemove(true)}
        busy={busy !== null}
        busyLabel={busy === "remove" ? "Removing…" : "Uploading…"}
        error={error}
        status={photo ? <div>{statusBadge[photo.moderationStatus]}</div> : null}
      />
      <Modal
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title="Remove your photo?"
        description="Your profile will show an illustration instead. You can add a photo again any time."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmRemove(false)}>
              Keep photo
            </Button>
            <Button variant="danger" onClick={() => void remove()}>
              Remove photo
            </Button>
          </>
        }
      >
        <p className="text-body-sm text-ink-muted">The photo file is deleted from our storage.</p>
      </Modal>
    </>
  );
}
