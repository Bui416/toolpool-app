export const categories = ['Power tools', 'Outdoor', 'Garden', 'Home & DIY'] as const
export type Category = typeof categories[number]
export type Tool = {
  id: string; name: string; owner: string; category: Category; brand: string; model: string
  condition: string; description: string; accessories: string; photos: string[]; sharing: boolean; location: string
}
export type Location = { id: string; owner: string; name: string }
export type Status = 'pending' | 'approved' | 'declined' | 'cancelled' | 'checked_out' | 'returned'
export type BorrowRequest = { id: string; toolId: string; borrower: string; start: string; end: string; status: Status }

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function saveTool(tools: Tool[], item: Tool, actor: string, newId: string, locations?: Location[]): { tools: Tool[]; error: string } {
  const name = item.name.trim()
  if (!name) return { tools, error: 'Please enter a name for your tool.' }
  if (item.owner !== actor || (item.id && !tools.some(t => t.id === item.id && t.owner === actor))) {
    return { tools, error: 'Only the owner can edit this tool.' }
  }
  let location = item.location
  if (locations) {
    const match = locations.find(l => l.owner === actor && sameText(l.name, item.location))
    if (!match) return { tools, error: 'Choose one of your locations for this tool.' }
    location = match.name
  }
  const saved = { ...item, name, location, id: item.id || newId }
  return { tools: item.id ? tools.map(t => t.id === item.id ? saved : t) : [...tools, saved], error: '' }
}
export function filterTools(tools: Tool[], query: string, category: string, location = 'All') {
  const q = query.trim().toLowerCase()
  return tools.filter(tool => (category === 'All' || tool.category === category) &&
    (location === 'All' || sameText(tool.location, location)) &&
    [tool.name, tool.owner, tool.description, tool.location].some(value => value.toLowerCase().includes(q)))
}

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024
const photoTypes: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif' }
export function validatePickedPhoto(photo: { mimeType?: string | null; fileName?: string | null; uri?: string; fileSize?: number | null }) {
  const extension = (photo.fileName || photo.uri || '').split('?')[0].split('.').pop()?.toLowerCase() ?? ''
  const type = photo.mimeType ? photo.mimeType.toLowerCase() : photoTypes[extension]
  if (!type || !Object.values(photoTypes).includes(type)) return 'Choose a JPEG, PNG, WebP, HEIC or GIF photo.'
  if (photo.fileSize == null) return 'The photo size could not be checked. Please choose another photo.'
  if (photo.fileSize > MAX_PHOTO_BYTES) return 'Choose a photo no larger than 5 MB.'
  return ''
}

export const MAX_PHOTOS = 6

export type Point = { x: number; y: number }
// What the AI suggests for one tool. Fields are plain text the person can still change.
export type Hint = { name: string; brand: string; model: string; category: Category; accessories: string }
export type Suggestion = Hint & { box: { x: number; y: number; w: number; h: number } }
export type Box = { x: number; y: number; w: number; h: number; hint?: Hint }
export const MIN_BOX = 24
export const MAX_SPLIT = 10
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '')
// The AI answer is untrusted: keep only well-formed tools, clamp boxes to the photo (fractions 0 to 1) and cap the count.
export function parseSuggestions(raw: unknown): Suggestion[] {
  const list = Array.isArray((raw as { tools?: unknown })?.tools) ? (raw as { tools: unknown[] }).tools : []
  const out: Suggestion[] = []
  for (const item of list) {
    const t = (item ?? {}) as Record<string, unknown>
    const b = (t.box ?? {}) as Record<string, unknown>
    const nums = [b.x, b.y, b.w, b.h].map(Number)
    const name = clean(t.name, 80)
    if (!name || nums.some(n => !Number.isFinite(n))) continue
    const [x, y] = [Math.min(Math.max(nums[0], 0), 1), Math.min(Math.max(nums[1], 0), 1)]
    const [w, h] = [Math.min(Math.max(nums[2], 0), 1 - x), Math.min(Math.max(nums[3], 0), 1 - y)]
    if (w <= 0 || h <= 0) continue
    const category = (categories as readonly string[]).includes(t.category as string) ? (t.category as Category) : 'Home & DIY'
    out.push({ name, brand: clean(t.brand, 60), model: clean(t.model, 60), category, accessories: clean(t.accessories, 200), box: { x, y, w, h } })
    if (out.length >= MAX_SPLIT) break
  }
  return out
}
// Places the AI's boxes on the on-screen picture; boxes too small to crop are dropped.
export function suggestionBoxes(items: Suggestion[], shown: { width: number; height: number }): Box[] {
  return items
    .map(({ box, ...hint }) => ({ x: box.x * shown.width, y: box.y * shown.height, w: box.w * shown.width, h: box.h * shown.height, hint }))
    .filter(b => b.w >= MIN_BOX && b.h >= MIN_BOX)
}
// A drag between two points becomes a box kept inside the picture; tiny accidental drags are ignored.
export function boxFromDrag(a: Point, b: Point, width: number, height: number): Box | null {
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max)
  const x1 = clamp(Math.min(a.x, b.x), width), x2 = clamp(Math.max(a.x, b.x), width)
  const y1 = clamp(Math.min(a.y, b.y), height), y2 = clamp(Math.max(a.y, b.y), height)
  if (x2 - x1 < MIN_BOX || y2 - y1 < MIN_BOX) return null
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}
// Converts a box drawn on the shrunken on-screen picture into pixels of the real photo.
export function cropRect(box: Box, shown: { width: number; height: number }, image: { width: number; height: number }) {
  const sx = image.width / shown.width, sy = image.height / shown.height
  const originX = Math.min(Math.max(0, Math.round(box.x * sx)), image.width - 1)
  const originY = Math.min(Math.max(0, Math.round(box.y * sy)), image.height - 1)
  return {
    originX, originY,
    width: Math.max(1, Math.min(Math.round(box.w * sx), image.width - originX)),
    height: Math.max(1, Math.min(Math.round(box.h * sy), image.height - originY)),
  }
}
export function fitPhoto(image: { width: number; height: number }, maxWidth: number, maxHeight: number) {
  const scale = Math.min(maxWidth / image.width, maxHeight / image.height)
  return { width: Math.max(1, Math.floor(image.width * scale)), height: Math.max(1, Math.floor(image.height * scale)) }
}
export function addBox(boxes: Box[], box: Box | null) {
  return box && boxes.length < MAX_SPLIT ? [...boxes, box] : boxes
}
export function saveBatch(tools: Tool[], items: { name: string; photo: string; hint?: Hint }[], actor: string, idBase: string, location: string, locations: Location[]): { tools: Tool[]; error: string } {
  if (!items.length) return { tools, error: 'Draw a box around at least one tool.' }
  if (items.length > MAX_SPLIT) return { tools, error: `Add up to ${MAX_SPLIT} tools at a time.` }
  const blank = items.findIndex(i => !i.name.trim())
  if (blank >= 0) return { tools, error: `Give tool ${blank + 1} a name.` }
  let list = tools
  for (const [i, item] of items.entries()) {
    const h = item.hint
    const draft: Tool = { id: '', name: item.name, owner: actor, category: h?.category ?? 'Power tools', brand: h?.brand ?? '', model: h?.model ?? '', condition: 'Good', description: '', accessories: h?.accessories ?? '', photos: [item.photo], sharing: true, location }
    const result = saveTool(list, draft, actor, `${idBase}-${i}`, locations)
    if (result.error) return { tools, error: result.error }
    list = result.tools
  }
  return { tools: list, error: '' }
}
export function addPhotos(existing: string[], uris: string[]) {
  const merged = [...existing, ...uris.filter(uri => !existing.includes(uri))]
  return { photos: merged.slice(0, MAX_PHOTOS), skipped: Math.max(0, merged.length - MAX_PHOTOS) }
}

export type Invitation = { id: string; name: string; contact: string; method: 'email' | 'text'; status: 'invited' | 'joined' | 'revoked' }

export function validateInvite(name: string, contact: string, members: string[], invitations: Invitation[]) {
  const cleanName = name.trim().replace(/\s+/g, ' ')
  const raw = contact.trim()
  const fail = (error: string) => ({ error, name: cleanName, contact: raw, method: 'email' as 'email' | 'text' })
  if (!cleanName) return fail('Enter your neighbour’s name.')
  if (cleanName.length > 40) return fail('Use a shorter name (40 characters or fewer).')
  if (members.some(m => sameText(m, cleanName))) return fail(`${cleanName} is already in your circle.`)
  let method: 'email' | 'text'
  let value: string
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) { method = 'email'; value = raw.toLowerCase() }
  else {
    const digits = raw.replace(/\D/g, '')
    if (!/^[+\d\s().-]+$/.test(raw) || digits.length < 10 || digits.length > 15) return fail('Enter a valid email address or mobile number.')
    method = 'text'; value = (raw.startsWith('+') ? '+' : '') + digits
  }
  if (invitations.some(i => i.status !== 'revoked' && i.contact === value)) return { ...fail('You have already invited this email or number.'), contact: value, method }
  return { error: '', name: cleanName, contact: value, method }
}

export const INVITE_LINK = 'https://bui416.github.io/toolpool-site/get.html'
export function inviteMessage(from: string, name: string, appLink = INVITE_LINK) {
  return `Hi ${name}! ${from} has invited you to join their ToolPool circle, a private group where neighbours share tools for free. Good neighbours. Great tools. Get the app here: ${appLink}`
}

export function inviteUrl(method: 'email' | 'text', contact: string, message: string, platform: 'ios' | 'android' = 'ios') {
  return method === 'email'
    ? `mailto:${contact}?subject=${encodeURIComponent('Join my ToolPool circle')}&body=${encodeURIComponent(message)}`
    : `sms:${contact}${platform === 'android' ? '?' : '&'}body=${encodeURIComponent(message)}`
}

export type SavedState = { version: number; me: string; share?: boolean; tools: Tool[]; locations: Location[]; requests: BorrowRequest[]; people: string[]; invitations: Invitation[] }

export const REVIEW_URL = 'https://toolpool-api-b416.azurewebsites.net/api/submit'
export const IDENTIFY_URL = 'https://toolpool-api-b416.azurewebsites.net/api/identify'
// Only the person's own choice (share === true) ever lets a tool leave the phone.
export const wantsReview = (share: boolean | undefined) => share === true
export function reviewPayload(tool: Pick<Tool, 'name' | 'brand' | 'model' | 'category' | 'condition' | 'description' | 'accessories' | 'location'>, submitter: string, photos: string[]) {
  return {
    consent: true as const, submitter, name: tool.name.trim(), brand: tool.brand, model: tool.model, category: tool.category,
    condition: tool.condition, description: tool.description, accessories: tool.accessories, location: tool.location, photos: photos.slice(0, MAX_PHOTOS),
  }
}
const withBase = (base: string) => (base.endsWith('/') ? base : `${base}/`)
export const SAVED_VERSION = 2
// Saved photo paths are relative to the app's documents folder because the full path changes when the app is updated.
export function toStored(state: Omit<SavedState, 'version'>, base: string): SavedState {
  const root = withBase(base)
  return { version: SAVED_VERSION, ...state, tools: state.tools.map(t => ({ ...t, photos: t.photos.map(p => (p.startsWith(`${root}photos/`) ? p.slice(root.length) : p)) })) }
}
export function parseSaved(text: string, base: string): Partial<SavedState> {
  const root = withBase(base)
  try {
    const raw = JSON.parse(text)
    if (!raw || typeof raw !== 'object') return {}
    const out: Partial<SavedState> = {}
    if (typeof raw.version === 'number') out.version = raw.version
    if (typeof raw.me === 'string') out.me = raw.me
    if (typeof raw.share === 'boolean') out.share = raw.share
    if (Array.isArray(raw.tools)) out.tools = raw.tools.map((t: Tool) => ({ ...t, photos: (Array.isArray(t.photos) ? t.photos : []).map(p => (p.startsWith('photos/') ? root + p : p)) }))
    if (Array.isArray(raw.locations)) out.locations = raw.locations
    if (Array.isArray(raw.requests)) out.requests = raw.requests
    if (Array.isArray(raw.people)) out.people = raw.people
    if (Array.isArray(raw.invitations)) out.invitations = raw.invitations
    return out
  } catch { return {} }
}

// Early test builds opened with fictional neighbours and sample requests. On update, keep only what belongs to the phone's owner.
const TEST_BUILD_OWNER = 'Rob'
const FICTIONAL_NEIGHBOURS = ['Mike', 'Sarah', 'Dave', 'James']
const SAMPLE_REQUEST_IDS = ['loan', 'request']
export function migrateSaved(saved: Partial<SavedState>): Partial<SavedState> {
  if ((saved.version ?? 1) >= SAVED_VERSION || Object.keys(saved).length === 0) return saved
  const tools = (saved.tools ?? []).filter(t => t.owner === TEST_BUILD_OWNER)
  return {
    ...saved,
    version: SAVED_VERSION,
    me: TEST_BUILD_OWNER,
    tools,
    locations: (saved.locations ?? []).filter(l => l.owner === TEST_BUILD_OWNER),
    requests: (saved.requests ?? []).filter(r => !SAMPLE_REQUEST_IDS.includes(r.id) && tools.some(t => t.id === r.toolId)),
    people: (saved.people ?? []).filter(p => p !== TEST_BUILD_OWNER && !FICTIONAL_NEIGHBOURS.includes(p)),
    invitations: saved.invitations ?? [],
  }
}

export function validateMyName(raw: string) {
  const name = raw.trim().replace(/\s+/g, ' ')
  if (!name) return { name, error: 'Please enter your name.' }
  if (name.length > 30) return { name, error: 'Use a name of 30 characters or fewer.' }
  return { name, error: '' }
}

export type LoanInput = { toolId: string; borrower: string; start: string; end: string }
export function newLoan(tool: Tool | undefined, input: LoanInput, existing: BorrowRequest[], today: string, newId: string): { request?: BorrowRequest; error: string } {
  const borrower = input.borrower.trim().replace(/\s+/g, ' ')
  if (!tool) return { error: 'Choose a tool to lend.' }
  if (!tool.sharing) return { error: 'Turn on "Available to lend" for this tool first.' }
  if (!borrower) return { error: 'Enter who is borrowing the tool.' }
  if (borrower.length > 40) return { error: 'Use a shorter name (40 characters or fewer).' }
  const dateError = validateDates(input.start, input.end, today)
  if (dateError) return { error: dateError }
  const request: BorrowRequest = { id: newId, toolId: tool.id, borrower, start: input.start, end: input.end, status: input.start === today ? 'checked_out' : 'approved' }
  if (hasConflict(request, existing)) return { error: 'These dates overlap another booking or loan for this tool.' }
  return { request, error: '' }
}

export function cleanLocationName(raw: string) {
  return raw.trim().replace(/\s+/g, ' ')
}
export function validateLocationName(raw: string) {
  const name = cleanLocationName(raw)
  if (name.length < 2) return 'Enter an area name, such as a town or neighbourhood.'
  if (name.length > 40) return 'Keep the location name to 40 characters or fewer.'
  if (!/^[\p{L} .,'&-]+$/u.test(name)) return 'Use an area name only. Please do not enter a street address or postal code.'
  return ''
}
export function addLocation(locations: Location[], owner: string, raw: string, newId: string): { locations: Location[]; error: string; name: string } {
  const error = validateLocationName(raw)
  if (error) return { locations, error, name: '' }
  const name = cleanLocationName(raw)
  const existing = locations.find(l => l.owner === owner && sameText(l.name, name))
  if (existing) return { locations, error: 'You already have that location.', name: existing.name }
  return { locations: [...locations, { id: newId, owner, name }], error: '', name }
}
export function removeLocation(locations: Location[], tools: Tool[], owner: string, locationId: string): { locations: Location[]; error: string } {
  const location = locations.find(l => l.id === locationId)
  if (!location || location.owner !== owner) return { locations, error: 'You can only remove your own locations.' }
  if (tools.some(t => t.owner === owner && sameText(t.location, location.name))) {
    return { locations, error: 'Move or delete the tools at this location first.' }
  }
  return { locations: locations.filter(l => l.id !== locationId), error: '' }
}
export function areaOptions(tools: Tool[]) {
  const seen = new Map<string, string>()
  for (const tool of tools) {
    const key = tool.location.trim().toLowerCase()
    if (key && !seen.has(key)) seen.set(key, tool.location.trim())
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b))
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
  if (action === 'cancel') return (tool.owner === actor || request.borrower === actor) && (request.status === 'pending' || request.status === 'approved')
  if (action === 'pickup') return tool.owner === actor && request.status === 'approved'
  if (action === 'return') return tool.owner === actor && request.status === 'checked_out'
  return false
}
export function day(offset = 0) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
