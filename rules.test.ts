import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { addBox, addLocation, addPhotos, areaOptions, boxFromDrag, canAct, cropRect, filterTools, fitPhoto, hasConflict, inviteMessage, inviteUrl, MAX_PHOTOS, MAX_SPLIT, migrateSaved, newLoan, parseSaved, parseSuggestions, removeLocation, reviewPayload, saveBatch, saveTool, suggestionBoxes, toStored, validateDates, validateInvite, validateMyName, validatePickedPhoto, wantsReview, type BorrowRequest, type Invitation, type Location, type Tool } from './rules.ts'
const tool: Tool = { id: 'a', name: 'Drill', owner: 'Rob', category: 'Power tools', brand: '', model: '', condition: 'Good', description: 'Useful for shelves', accessories: '', photos: [], sharing: true, location: 'Mississauga' }
const request: BorrowRequest = { id: '1', toolId: 'a', borrower: 'Mike', start: '2027-01-02', end: '2027-01-04', status: 'pending' }
const robPlaces: Location[] = [{ id: 'l1', owner: 'Rob', name: 'Mississauga' }, { id: 'l2', owner: 'Rob', name: 'Blue Mountain' }]
test('AI suggestions are cleaned up, boxes stay inside the photo, and they become boxes on screen', () => {
  const found = parseSuggestions({ tools: [
    { name: ' Cordless   drill ', brand: 'DeWalt', model: '', category: 'Power tools', accessories: 'two batteries', box: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } },
    { name: 'Shears', category: 'Nonsense', box: { x: 0.8, y: 0.5, w: 0.9, h: 0.9 } },
    { name: '', box: { x: 0, y: 0, w: 1, h: 1 } },
    { name: 'No box' },
    { name: 'Zero size', box: { x: 0.5, y: 0.5, w: 0, h: 0.2 } },
  ] })
  assert.deepEqual(found.map(f => f.name), ['Cordless drill', 'Shears'])
  assert.equal(found[1].category, 'Home & DIY')
  assert.ok(found[1].box.x + found[1].box.w <= 1 && found[1].box.y + found[1].box.h <= 1)
  assert.deepEqual(parseSuggestions('garbage'), [])
  assert.equal(parseSuggestions({ tools: Array.from({ length: 30 }, () => ({ name: 'T', box: { x: 0, y: 0, w: 0.5, h: 0.5 } })) }).length, MAX_SPLIT)
  const boxes = suggestionBoxes([...found, { ...found[0], name: 'Speck', box: { x: 0, y: 0, w: 0.01, h: 0.01 } }], { width: 200, height: 100 })
  assert.equal(boxes.length, 2)
  assert.deepEqual([boxes[0].x, boxes[0].y, boxes[0].w, boxes[0].h], [20, 20, 60, 40])
  assert.equal(boxes[0].hint?.brand, 'DeWalt')
})
test('tools made from AI suggestions keep the suggested details', () => {
  const hint = { name: 'Drill', brand: 'DeWalt', model: 'DCD771', category: 'Power tools' as const, accessories: 'charger' }
  const result = saveBatch([], [{ name: 'My drill', photo: 'p.jpg', hint }, { name: 'Hammer', photo: 'q.jpg' }], 'Rob', 'b', 'Mississauga', robPlaces)
  assert.equal(result.error, '')
  assert.deepEqual([result.tools[0].name, result.tools[0].brand, result.tools[0].model, result.tools[0].accessories], ['My drill', 'DeWalt', 'DCD771', 'charger'])
  assert.equal(result.tools[1].brand, '')
})
test('a tool only leaves the phone when the person chose to share, and the payload carries no contacts', () => {
  assert.equal(wantsReview(undefined), false)
  assert.equal(wantsReview(false), false)
  assert.equal(wantsReview(true), true)
  const payload = reviewPayload({ ...tool, name: '  Drill ' }, 'Rob', Array(9).fill('abc'))
  assert.equal(payload.consent, true)
  assert.equal(payload.name, 'Drill')
  assert.equal(payload.photos.length, MAX_PHOTOS)
  assert.deepEqual(Object.keys(payload).sort(), ['accessories', 'brand', 'category', 'condition', 'consent', 'description', 'location', 'model', 'name', 'photos', 'submitter'])
})
test('the sharing choice is saved and reloaded', () => {
  const state = { me: 'Rob', share: true, tools: [], locations: [], requests: [], people: [], invitations: [] }
  assert.equal(parseSaved(JSON.stringify(toStored(state, 'file:///docs/')), 'file:///docs/').share, true)
  assert.equal(parseSaved(JSON.stringify({ version: 2, me: 'Rob' }), 'file:///docs/').share, undefined)
})
test('adding a tool requires a name and only allows the current owner', () => {
  const draft = { ...tool, id: '', name: '  Saw  ' }
  assert.equal(saveTool([], draft, 'Rob', 'new').tools[0].name, 'Saw')
  assert.equal(saveTool([], { ...draft, name: '  ' }, 'Rob', 'new').tools.length, 0)
  assert.ok(saveTool([tool], { ...tool, owner: 'Mike' }, 'Mike', 'new').error)
})
test('a new tool is saved under its owner at one of the owner\'s own locations', () => {
  const draft = { ...tool, id: '', location: 'blue mountain' }
  const saved = saveTool([], draft, 'Rob', 'new', robPlaces)
  assert.equal(saved.tools[0].owner, 'Rob')
  assert.equal(saved.tools[0].location, 'Blue Mountain')
  assert.ok(saveTool([], { ...draft, location: 'Oakville' }, 'Rob', 'new', robPlaces).error)
  assert.ok(saveTool([], draft, 'Rob', 'new', [{ id: 'x', owner: 'Mike', name: 'Blue Mountain' }]).error)
})
test('filter combines search, category and location', () => {
  assert.equal(filterTools([tool], 'SHELVES', 'Power tools').length, 1)
  assert.equal(filterTools([tool], 'rob', 'Garden').length, 0)
  assert.equal(filterTools([tool], '', 'All', 'mississauga').length, 1)
  assert.equal(filterTools([tool], '', 'All', 'Blue Mountain').length, 0)
  assert.equal(filterTools([tool], 'missis', 'All').length, 1)
})
test('locations are validated, de-duplicated per user and protected while in use', () => {
  assert.ok(addLocation([], 'Rob', '123 Main Street', 'n').error)
  assert.ok(addLocation([], 'Rob', 'L5B 3Y3', 'n').error)
  assert.ok(addLocation([], 'Rob', ' ', 'n').error)
  const added = addLocation(robPlaces, 'Rob', '  collingwood ', 'n')
  assert.equal(added.name, 'collingwood')
  assert.equal(added.locations.length, 3)
  assert.equal(addLocation(robPlaces, 'Rob', 'BLUE  MOUNTAIN', 'n').error, 'You already have that location.')
  assert.equal(addLocation(robPlaces, 'Mike', 'Blue Mountain', 'n').error, '')
  assert.ok(removeLocation(robPlaces, [tool], 'Rob', 'l1').error)
  assert.ok(removeLocation(robPlaces, [tool], 'Mike', 'l2').error)
  assert.equal(removeLocation(robPlaces, [tool], 'Rob', 'l2').locations.length, 1)
})
test('area filter lists each area once, ignoring case', () => {
  const tools = [tool, { ...tool, id: 'b', location: 'mississauga' }, { ...tool, id: 'c', location: 'Collingwood' }, { ...tool, id: 'd', location: '' }]
  assert.deepEqual(areaOptions(tools), ['Collingwood', 'Mississauga'])
})
test('photo must be an image of 5 MB or less', () => {
  assert.equal(validatePickedPhoto({ mimeType: 'image/jpeg', fileSize: 5 * 1024 * 1024 }), '')
  assert.equal(validatePickedPhoto({ fileName: 'tool.PNG', fileSize: 10 }), '')
  assert.equal(validatePickedPhoto({ mimeType: 'image/heic', fileSize: 10 }), '')
  assert.equal(validatePickedPhoto({ fileName: 'IMG_0001.HEIC', fileSize: 10 }), '')
  assert.ok(validatePickedPhoto({ mimeType: 'application/pdf', fileSize: 10 }))
  assert.ok(validatePickedPhoto({ mimeType: 'image/png', fileSize: 5 * 1024 * 1024 + 1 }))
  assert.ok(validatePickedPhoto({ mimeType: 'image/png', fileSize: null }))
  assert.ok(validatePickedPhoto({ uri: 'file:///x/photo', fileSize: 10 }))
})
test('validate dates', () => {
  assert.ok(validateDates('2027-02-30', '2027-03-01', '2027-01-01'))
  assert.ok(validateDates('2027-01-02', '2027-01-01', '2027-01-01'))
  assert.ok(validateDates('2026-12-31', '2027-01-01', '2027-01-01'))
  assert.equal(validateDates('2027-01-01', '2027-01-01', '2027-01-01'), '')
})
test('approved ranges cannot overlap, including endpoints', () => {
  const other: BorrowRequest = { ...request, id: '2', start: '2027-01-04', end: '2027-01-05', status: 'approved' }
  assert.equal(hasConflict(request, [other]), true)
  assert.equal(hasConflict(request, [{ ...other, status: 'declined' }]), false)
  assert.equal(hasConflict(request, [{ ...other, toolId: 'b' }]), false)
})
test('owner approves and borrower cancels', () => {
  assert.equal(canAct(request, tool, 'Rob', 'approve'), true)
  assert.equal(canAct(request, tool, 'Mike', 'approve'), false)
  assert.equal(canAct(request, tool, 'Mike', 'cancel'), true)
})
test('a tool can hold several photos, without duplicates, up to the limit', () => {
  assert.deepEqual(addPhotos(['a'], ['a', 'b']), { photos: ['a', 'b'], skipped: 0 })
  const many = Array.from({ length: MAX_PHOTOS + 2 }, (_, i) => `p${i}`)
  const result = addPhotos([], many)
  assert.equal(result.photos.length, MAX_PHOTOS)
  assert.equal(result.skipped, 2)
})
test('invitations accept an email or a mobile number and reject mistakes and repeats', () => {
  const sent: Invitation[] = [{ id: 'i1', name: 'Alex', contact: 'alex@example.com', method: 'email', status: 'invited' }]
  assert.deepEqual(validateInvite(' Sam ', 'Sam@Example.com', ['Rob'], sent), { error: '', name: 'Sam', contact: 'sam@example.com', method: 'email' })
  assert.deepEqual(validateInvite('Sam', '(416) 555-0123', ['Rob'], sent), { error: '', name: 'Sam', contact: '4165550123', method: 'text' })
  assert.equal(validateInvite('Sam', '+1 416 555 0123', ['Rob'], sent).contact, '+14165550123')
  assert.match(validateInvite('', 'sam@example.com', ['Rob'], sent).error, /name/i)
  assert.match(validateInvite('Sam', 'not a contact', ['Rob'], sent).error, /valid email/i)
  assert.match(validateInvite('Sam', '12345', ['Rob'], sent).error, /valid email/i)
  assert.match(validateInvite('rob', 'rob@example.com', ['Rob'], sent).error, /already in your circle/)
  assert.match(validateInvite('Alex2', 'ALEX@example.com', ['Rob'], sent).error, /already invited/)
  assert.equal(validateInvite('Alex2', 'alex@example.com', ['Rob'], [{ ...sent[0], status: 'revoked' }]).error, '')
})
test('the invitation opens Mail or Messages with the message filled in', () => {
  const message = inviteMessage('Rob', 'Alex')
  assert.match(message, /Hi Alex! Rob has invited you/)
  assert.match(message, /https:\/\/bui416\.github\.io\/toolpool-site\/get\.html$/)
  assert.match(inviteMessage('Rob', 'Alex', 'https://example.com/x'), /x$/)
  assert.equal(inviteUrl('email', 'alex@example.com', message).startsWith('mailto:alex@example.com?subject='), true)
  const text = inviteUrl('text', '+14165550123', message)
  assert.equal(text.startsWith('sms:+14165550123&body='), true)
  assert.equal(text.includes(' '), false)
  assert.equal(inviteUrl('text', '+14165550123', message, 'android').startsWith('sms:+14165550123?body='), true)
})
test('saved data keeps photos by a path that survives app updates', () => {
  const state = { me: 'Rob', tools: [{ ...tool, photos: ['file:///old/Documents/photos/a.jpg', 'file:///cache/b.jpg'] }], locations: [], requests: [], people: ['Rob'], invitations: [] }
  const stored = toStored(state, 'file:///old/Documents/')
  assert.deepEqual(stored.tools[0].photos, ['photos/a.jpg', 'file:///cache/b.jpg'])
  const loaded = parseSaved(JSON.stringify(stored), 'file:///new/Documents/')
  assert.deepEqual(loaded.tools?.[0].photos, ['file:///new/Documents/photos/a.jpg', 'file:///cache/b.jpg'])
  assert.deepEqual(parseSaved('not json', 'file:///x/'), {})
  assert.deepEqual(parseSaved('{"people":["Rob"],"tools":"oops"}', 'file:///x/'), { people: ['Rob'] })
})
test('data saved by early test builds loses the fictional neighbours but keeps the owner’s own things', () => {
  const mine = { ...tool, id: 'drill', owner: 'Rob' }
  const fake = { ...tool, id: 'ladder', owner: 'Dave' }
  const saved = {
    version: 1, me: 'Mike', tools: [mine, fake],
    locations: [{ id: 'rob-1', owner: 'Rob', name: 'Mississauga' }, { id: 'dave-1', owner: 'Dave', name: 'Blue Mountain' }],
    requests: [{ id: 'loan', toolId: 'ladder', borrower: 'Mike', start: '2027-01-01', end: '2027-01-05', status: 'checked_out' as const }, { id: 'r9', toolId: 'drill', borrower: 'Alex', start: '2027-01-01', end: '2027-01-02', status: 'returned' as const }],
    people: ['Rob', 'Mike', 'Sarah', 'Alex'], invitations: [],
  }
  const result = migrateSaved(saved)
  assert.equal(result.version, 2)
  assert.equal(result.me, 'Rob')
  assert.deepEqual(result.tools?.map(t => t.id), ['drill'])
  assert.deepEqual(result.locations?.map(l => l.id), ['rob-1'])
  assert.deepEqual(result.requests?.map(r => r.id), ['r9'])
  assert.deepEqual(result.people, ['Alex'])
  assert.deepEqual(migrateSaved({}), {})
  const current = { version: 2, me: 'Sam', tools: [fake] }
  assert.deepEqual(migrateSaved(current), current)
})
test('lending records who has a tool, books ahead, and refuses overlaps and bad input', () => {
  const today = '2027-01-10'
  const existing: BorrowRequest[] = []
  const now = newLoan(tool, { toolId: 'a', borrower: ' Alex ', start: today, end: '2027-01-12' }, existing, today, 'n1')
  assert.deepEqual(now.request, { id: 'n1', toolId: 'a', borrower: 'Alex', start: today, end: '2027-01-12', status: 'checked_out' })
  const later = newLoan(tool, { toolId: 'a', borrower: 'Sam', start: '2027-01-20', end: '2027-01-22' }, [now.request!], today, 'n2')
  assert.equal(later.request?.status, 'approved')
  assert.match(newLoan(tool, { toolId: 'a', borrower: 'Sam', start: '2027-01-12', end: '2027-01-13' }, [now.request!], today, 'n3').error, /overlap/)
  assert.match(newLoan(tool, { toolId: 'a', borrower: '', start: today, end: today }, existing, today, 'n4').error, /who is borrowing/i)
  assert.match(newLoan(tool, { toolId: 'a', borrower: 'Sam', start: '2027-01-01', end: today }, existing, today, 'n5').error, /past/)
  assert.match(newLoan({ ...tool, sharing: false }, { toolId: 'a', borrower: 'Sam', start: today, end: today }, existing, today, 'n6').error, /Available to lend/)
  assert.match(newLoan(undefined, { toolId: 'x', borrower: 'Sam', start: today, end: today }, existing, today, 'n7').error, /Choose a tool/)
  assert.equal(canAct(later.request!, tool, 'Rob', 'cancel'), true)
})
test('your name must be present and short', () => {
  assert.deepEqual(validateMyName('  Rob  Braine '), { name: 'Rob Braine', error: '' })
  assert.match(validateMyName('   ').error, /enter your name/i)
  assert.match(validateMyName('x'.repeat(31)).error, /30/)
})
test('a drag on the picture becomes a box that stays inside it, and tiny drags are ignored', () => {
  assert.deepEqual(boxFromDrag({ x: 100, y: 80 }, { x: 20, y: 10 }, 300, 200), { x: 20, y: 10, w: 80, h: 70 })
  assert.deepEqual(boxFromDrag({ x: -40, y: 150 }, { x: 500, y: 400 }, 300, 200), { x: 0, y: 150, w: 300, h: 50 })
  assert.equal(boxFromDrag({ x: 10, y: 10 }, { x: 20, y: 90 }, 300, 200), null)
  assert.deepEqual(addBox([], null), [])
  const many = Array.from({ length: MAX_SPLIT }, () => ({ x: 0, y: 0, w: 30, h: 30 }))
  assert.equal(addBox(many, { x: 1, y: 1, w: 40, h: 40 }).length, MAX_SPLIT)
})
test('a box drawn on the shrunken picture is converted to pixels of the real photo', () => {
  const image = { width: 4000, height: 3000 }
  const shown = fitPhoto(image, 320, 460)
  assert.deepEqual(shown, { width: 320, height: 240 })
  assert.deepEqual(cropRect({ x: 160, y: 120, w: 80, h: 60 }, shown, image), { originX: 2000, originY: 1500, width: 1000, height: 750 })
  const edge = cropRect({ x: 300, y: 220, w: 100, h: 100 }, shown, image)
  assert.equal(edge.originX + edge.width <= image.width, true)
  assert.equal(edge.originY + edge.height <= image.height, true)
  assert.deepEqual(fitPhoto({ width: 1000, height: 4000 }, 320, 460), { width: 115, height: 460 })
})
test('several tools from one photo are added together under the owner, or none are', () => {
  const places: Location[] = [{ id: 'l1', owner: 'Rob', name: 'Mississauga' }]
  const items = [{ name: ' Drill ', photo: 'file:///a.jpg' }, { name: 'Saw', photo: 'file:///b.jpg' }]
  const ok = saveBatch([], items, 'Rob', 'batch', 'Mississauga', places)
  assert.equal(ok.error, '')
  assert.deepEqual(ok.tools.map(t => [t.id, t.name, t.owner, t.location, t.photos.length]), [['batch-0', 'Drill', 'Rob', 'Mississauga', 1], ['batch-1', 'Saw', 'Rob', 'Mississauga', 1]])
  assert.match(saveBatch([], [items[0], { name: '  ', photo: 'x' }], 'Rob', 'b', 'Mississauga', places).error, /tool 2/)
  assert.match(saveBatch([], [], 'Rob', 'b', 'Mississauga', places).error, /at least one/)
  const bad = saveBatch([tool], items, 'Rob', 'b', 'Nowhere', places)
  assert.match(bad.error, /your locations/)
  assert.deepEqual(bad.tools, [tool])
})
