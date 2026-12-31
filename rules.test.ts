import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { canAct, filterTools, hasConflict, validateDates, type BorrowRequest, type Tool } from './rules.ts'
const tool: Tool = { id: 'a', name: 'Drill', owner: 'Rob', category: 'Power tools', brand: '', model: '', condition: 'Good', description: 'Useful for shelves', accessories: '', photo: '', sharing: true }
const request: BorrowRequest = { id: '1', toolId: 'a', borrower: 'Mike', start: '2027-01-02', end: '2027-01-04', status: 'pending' }
test('filter combines search and category', () => {
  assert.equal(filterTools([tool], 'SHELVES', 'Power tools').length, 1)
  assert.equal(filterTools([tool], 'rob', 'Garden').length, 0)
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
