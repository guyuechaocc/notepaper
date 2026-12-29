const MINUTE = 60_000
const HOUR = 3_600_000
const DAY = 86_400_000

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

/** 便签列表使用的相对时间，例如：刚刚 / 5 分钟前 / 今天 14:30 / 昨天 09:12 / 12月28日 */
export function formatRelativeTime(ts: number, now: number = Date.now()): string {
  const diff = now - ts
  if (diff < MINUTE) return '刚刚'
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} 分钟前`

  const d = new Date(ts)
  const n = new Date(now)
  const startOfToday = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime()
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`

  if (ts >= startOfToday) return `今天 ${hm}`
  if (ts >= startOfToday - DAY) return `昨天 ${hm}`
  if (d.getFullYear() === n.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日`
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}

export function formatClock(ts: number): string {
  const d = new Date(ts)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}
