export const categories = ['Power tools', 'Outdoor', 'Garden', 'Home & DIY'] as const
export type Category = typeof categories[number]
export type Tool = {
  id: string; name: string; owner: string; category: Category; brand: string; model: string
  condition: string; description: string; accessories: string; photo: string; sharing: boolean
}
export type Status = 'pending' | 'approved' | 'declined' | 'cancelled' | 'checked_out' | 'returned'
export type BorrowRequest = { id: string; toolId: string; borrower: string; start: string; end: string; status: Status }

export function filterTools(tools: Tool[], query: string, category: string) {
  const q = query.trim().toLowerCase()
  return tools.filter(tool => (category === 'All' || tool.category === category) &&
    [tool.name, tool.owner, tool.description].some(value => value.toLowerCase().includes(q)))
}
export function hasConflict(request: BorrowRequest, requests: BorrowRequest[]) {
  return requests.some(other => other.id !== request.id && other.toolId === request.toolId &&
    (other.status === 'approved' || other.status === 'checked_out') &&
    request.start <= other.end && other.start <= request.end)
}
export function validateDates(start: string, end: string, today: string) {
  const valid = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    const date = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
  }
  if (!valid(start) || !valid(end)) return 'Enter valid dates in YYYY-MM-DD format.'
  if (start < today) return 'Pickup cannot be in the past.'
  if (end < start) return 'Return must be on or after pickup.'
  return ''
}
export function canAct(request: BorrowRequest, tool: Tool, actor: string, action: string) {
  if (action === 'approve' || action === 'decline') return tool.owner === actor && request.status === 'pending'
  if (action === 'cancel') return request.borrower === actor && (request.status === 'pending' || request.status === 'approved')
  if (action === 'pickup') return tool.owner === actor && request.status === 'approved'
  if (action === 'return') return tool.owner === actor && request.status === 'checked_out'
  return false
}
export function day(offset = 0) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
