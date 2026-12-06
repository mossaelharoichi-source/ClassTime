/**
 * Download a Blob consistently across Desktop, Android, iOS Safari, and iOS Home Screen PWA.
 */
export function downloadBlob(blob, filename) {
  const isIosStandalone =
    typeof window !== 'undefined' &&
    window.navigator &&
    window.navigator.standalone === true;

  if (
    isIosStandalone &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File === 'function'
  ) {
    try {
      const file = new File([blob], filename, {
        type: blob.type || 'application/octet-stream'
      });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: filename }).catch(() => {
          triggerAnchorDownload(blob, filename);
        });
        return;
      }
    } catch {
      // Fall through to anchor download
    }
  }

  triggerAnchorDownload(blob, filename);
}

function triggerAnchorDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
