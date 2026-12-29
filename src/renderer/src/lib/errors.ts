/** 去掉 Electron IPC 包装的错误前缀，得到面向用户的错误信息 */
export function friendlyError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback
  const cleaned = err.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
  return cleaned || fallback
}
