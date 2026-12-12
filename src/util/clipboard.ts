/**
 * Copies text to the clipboard and reports whether it really happened.
 *
 * Tries the async Clipboard API first. It is missing on insecure origins (plain http on a LAN address)
 * and in older browsers, and it rejects when permission is denied. In either case it falls back to a
 * hidden <textarea> and `document.execCommand('copy')`, which still works in many of those places.
 * Returns false only when both paths fail, so callers never claim a copy that did not happen.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  if (clipboard && typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(text);
      return true;
    } catch {
      // Permission denied or no focus: try the legacy path below.
    }
  }
  return copyWithExecCommand(text);
}

function copyWithExecCommand(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) {
    return false;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  // Off-screen rather than display:none, which some browsers refuse to select from.
  textarea.style.position = 'fixed';
  textarea.style.top = '-1000px';
  textarea.style.left = '-1000px';
  textarea.style.opacity = '0';
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  document.body.appendChild(textarea);
  try {
    textarea.select();
    // Deprecated, but it is the only fallback where the async Clipboard API is unavailable.
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    textarea.remove();
    previousFocus?.focus();
  }
}
