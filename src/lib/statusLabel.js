// User-facing status labels. Internal status codes (e.g. CAUTION) stay unchanged.
export const STATUS_LABEL = Object.freeze({
  GO: 'GO',
  CAUTION: 'MAYBE',
  'NO-GO': 'NO-GO',
  UNKNOWN: 'UNKNOWN',
});

export function statusLabel(status) {
  return STATUS_LABEL[status] ?? status ?? 'UNKNOWN';
}
