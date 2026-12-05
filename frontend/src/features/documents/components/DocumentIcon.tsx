import { useEffect, useState } from 'react';
import { File, FileImage, FileText } from 'lucide-react';
import type { DocumentDto } from '@site/shared';
import { fetchDocumentBlob } from '../documents-api';

function iconFor(mimeType: string) {
  if (mimeType.startsWith('image/')) return FileImage;
  if (mimeType === 'application/pdf' || mimeType.startsWith('text/')) return FileText;
  return File;
}

/**
 * A small preview of a photo. The image needs the bearer token, so it is fetched as a blob and
 * shown through an object URL, which is revoked when the row goes away. Only photos that are
 * images are fetched; everything else (and any failure) falls back to the file-type icon.
 */
function usePhotoPreview(document: DocumentDto): string | null {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const isPhoto = document.category === 'PHOTO' && document.mimeType.startsWith('image/');

  useEffect(() => {
    if (!isPhoto) return;
    const controller = new AbortController();
    let objectUrl: string | null = null;
    fetchDocumentBlob(document.id, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewUrl(objectUrl);
      })
      .catch(() => undefined); // No preview is not an error: the icon is shown instead.
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [document.id, isPhoto]);

  return previewUrl;
}

/** The leading visual of a document row: a photo thumbnail, or an icon for its file type. */
export function DocumentIcon({ document }: { document: DocumentDto }) {
  const previewUrl = usePhotoPreview(document);
  if (previewUrl) {
    return (
      <img
        src={previewUrl}
        alt=""
        className="size-10 shrink-0 rounded-control border object-cover"
      />
    );
  }
  const Icon = iconFor(document.mimeType);
  return (
    <span
      aria-hidden="true"
      className="flex size-10 shrink-0 items-center justify-center rounded-control bg-brand-soft text-brand-strong"
    >
      <Icon className="size-5" />
    </span>
  );
}
