export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled';

export function downloadBlobFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Shares a generated file via the native Web Share API (WhatsApp, Telegram,
 * Drive, etc.) on supporting mobile/desktop browsers. Falls back cleanly to a
 * standard browser download when Web Share files aren't supported.
 * Returns `'cancelled'` silently when the user dismisses the share sheet.
 */
export async function shareOrDownloadFile(
  blob: Blob,
  filename: string,
  title: string
): Promise<ShareOutcome> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, {
        type: blob.type || 'application/octet-stream',
      });
      const canShareFiles =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;

      if (canShareFiles) {
        await navigator.share({ files: [file], title });
        return 'shared';
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      if (err && typeof err === 'object' && 'name' in err && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Any other error (e.g., NotAllowedError on desktop) falls through to download
    }
  }

  downloadBlobFile(blob, filename);
  return 'downloaded';
}
