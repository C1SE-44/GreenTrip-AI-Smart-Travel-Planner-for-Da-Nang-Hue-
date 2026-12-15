const GOOGLE_IDENTITY_SRC = 'https://accounts.google.com/gsi/client';

let pendingLoad: Promise<void> | null = null;

/** Loads Google Identity Services on demand (first time the login modal opens). */
export function loadGoogleIdentity(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (pendingLoad) return pendingLoad;

  pendingLoad = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GOOGLE_IDENTITY_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      pendingLoad = null;
      script.remove();
      reject(new Error('Không tải được Google Identity Services.'));
    };
    document.head.appendChild(script);
  });
  return pendingLoad;
}
