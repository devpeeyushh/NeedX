import { statusOf } from '../utils/status'

export function Status({ value }) {
  return <span className={`status-pill status-${value}`}><i className={`status-dot dot-${value}`} />{statusOf(value).label}</span>
}

