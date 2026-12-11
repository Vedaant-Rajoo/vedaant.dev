import { subject } from '../data/not-found';

// Fills the reserved path readout and email subject on /404 with JS enabled.
export function initNotFound(doc: Document = document, pathname: string = location.pathname) {
  const pathEl = doc.getElementById('path');
  const report = doc.getElementById('report') as HTMLAnchorElement | null;
  if (pathEl) {
    pathEl.textContent = pathname;
  }
  if (report) {
    report.href += `?subject=${encodeURIComponent(subject(pathname))}`;
  }
}
