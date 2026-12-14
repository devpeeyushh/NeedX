export const STATUS = {
  safe: { label: 'Stable', color: '#168564' },
  warning: { label: 'At risk', color: '#9b5a03' },
  critical: { label: 'Critical', color: '#c43551' },
}

export function statusOf(status) {
  return STATUS[status] || STATUS.safe
}
