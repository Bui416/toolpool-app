import React from 'react'
import { Alert, Linking } from 'react-native'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import App from './App'

jest.mock('expo-file-system', () => {
  const store: Record<string, string> = {}
  const join = (parts: unknown[]) => parts.map(p => (typeof p === 'string' ? p : (p as { uri: string }).uri)).reduce((a, b) => (a.endsWith('/') ? a + b : `${a}/${b}`))
  class File {
    uri: string
    constructor(...parts: unknown[]) { this.uri = join(parts) }
    get exists() { return this.uri in store }
    create() { store[this.uri] = store[this.uri] ?? '' }
    textSync() { return store[this.uri] }
    writeSync(content: string) { store[this.uri] = content }
    copySync(to: File) { store[to.uri] = store[this.uri] ?? '' }
    delete() { delete store[this.uri] }
  }
  class Directory {
    uri: string
    exists = true
    constructor(...parts: unknown[]) { this.uri = join(parts).replace(/\/?$/, '/') }
    create() {}
    list() { return [] }
  }
  return { File, Directory, Paths: { document: new Directory('file:///docs/') }, __reset: () => { for (const key of Object.keys(store)) delete store[key] } }
})

jest.mock('./submit', () => ({
  sendForReview: jest.fn(async () => true),
  identifyTools: jest.fn(async () => [
    { name: 'Cordless drill', brand: 'DeWalt', model: 'DCD771', category: 'Power tools', accessories: 'charger', box: { x: 0.05, y: 0.1, w: 0.4, h: 0.5 } },
    { name: 'Hammer', brand: '', model: '', category: 'Home & DIY', accessories: '', box: { x: 0.55, y: 0.2, w: 0.4, h: 0.6 } },
  ]),
}))

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default)

jest.mock('expo-image-manipulator', () => {
  let n = 0
  return {
    SaveFormat: { JPEG: 'jpeg' },
    manipulateAsync: jest.fn(async (_uri: string, actions: unknown[]) => ({ uri: actions.length ? `file:///crop-${++n}.jpg` : 'file:///upright.jpg', width: 1000, height: 800 })),
  }
})

jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(async () => ({
    canceled: false,
    assets: [
      { uri: 'file:///tool.jpg', mimeType: 'image/jpeg', fileName: 'tool.jpg', fileSize: 1000 },
      { uri: 'file:///tool2.heic', mimeType: 'image/heic', fileName: 'tool2.heic', fileSize: 1000 },
    ],
  })),
}))

beforeEach(() => (jest.requireMock('expo-file-system') as { __reset: () => void }).__reset())
afterEach(() => jest.restoreAllMocks())

const welcome = async (name = 'Rob') => {
  await fireEvent.changeText(screen.getByLabelText('What should we call you?'), name)
  await fireEvent.press(screen.getByText('Get started'))
}
const addTool = async (name: string) => {
  await fireEvent.press(screen.getByText('Add Tool'))
  await fireEvent.press(await screen.findByText('Skip for now and enter details by hand'))
  await fireEvent.changeText(await screen.findByLabelText('Tool name *'), name)
  await fireEvent.changeText(screen.getByLabelText('Add your first location'), 'Mississauga')
  await fireEvent.press(screen.getByText('Add location'))
  await fireEvent.press(screen.getByText('Add tool'))
}

test('the app starts empty and asks for your name', async () => {
  await render(<App />)
  expect(screen.queryByText(/demo/i)).toBeNull()
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
  await fireEvent.press(screen.getByText('Get started'))
  expect(alert).toHaveBeenCalledWith('Your name', expect.stringMatching(/name/i))
  await welcome('Rob')
  expect(await screen.findByText(/Good to see you, Rob/)).toBeTruthy()
  expect(screen.getByText('Your shed is empty')).toBeTruthy()
})

test('Add Tool starts with a photo, then the details, and the tool lands in your shed', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
  await render(<App />)
  await welcome()
  await fireEvent.press(screen.getByText('Add Tool'))
  expect(await screen.findByText('Start with a photo')).toBeTruthy()

  await fireEvent.press(screen.getByText('Choose from library'))
  expect(await screen.findByLabelText('Selected tool photo 1')).toBeTruthy()
  expect(screen.getByLabelText('Selected tool photo 2')).toBeTruthy()
  expect(screen.getByText('Tool details')).toBeTruthy()

  await fireEvent.press(screen.getByLabelText('Remove photo 2'))
  expect(screen.queryByLabelText('Selected tool photo 2')).toBeNull()
  await fireEvent.press(screen.getByText('Add more photos'))
  expect(await screen.findByLabelText('Selected tool photo 2')).toBeTruthy()

  await fireEvent.changeText(screen.getByLabelText('Tool name *'), 'Test saw')
  await fireEvent.changeText(screen.getByLabelText('Add your first location'), 'Mississauga')
  await fireEvent.press(screen.getByText('Add location'))
  await fireEvent.press(screen.getByText('Add tool'))

  expect(alert).toHaveBeenCalledWith('Added to your shed', expect.stringContaining('Test saw'))
  expect(await screen.findByText('Test saw')).toBeTruthy()
  expect(screen.getByLabelText('Test saw')).toBeTruthy()
})

test('several tools in one photo: draw boxes, name them, and each becomes its own tool with its own photo', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
  await render(<App />)
  await welcome()
  await fireEvent.press(screen.getByText('Add Tool'))
  await fireEvent.press(await screen.findByText('Several tools in one photo'))
  await fireEvent.press(await screen.findByText('Choose from library'))
  const area = await screen.findByLabelText('Photo. Drag to draw a box around each tool.')

  const draw = async (x1: number, y1: number, x2: number, y2: number) => {
    await fireEvent(area, 'responderGrant', { nativeEvent: { locationX: x1, locationY: y1 } })
    await fireEvent(area, 'responderMove', { nativeEvent: { locationX: x2, locationY: y2 } })
    await fireEvent(area, 'responderRelease', { nativeEvent: { locationX: x2, locationY: y2 } })
  }
  await draw(5, 5, 8, 8)
  expect(screen.getByText('Draw at least one box')).toBeTruthy()
  await draw(10, 10, 200, 180)
  await draw(250, 20, 500, 400)
  await fireEvent.press(await screen.findByText('Make 2 tools'))

  expect(await screen.findByText('Name your tools')).toBeTruthy()
  await fireEvent.press(screen.getByText('Add 2 tools'))
  expect(alert).toHaveBeenCalledWith('Cannot add these tools', expect.stringMatching(/tool 1/))
  await fireEvent.changeText(screen.getByLabelText('Name of tool 1'), 'Hammer')
  await fireEvent.changeText(screen.getByLabelText('Name of tool 2'), 'Saw')
  await fireEvent.changeText(screen.getByLabelText('Add your first location'), 'Mississauga')
  await fireEvent.press(screen.getByText('Add location'))
  await fireEvent.press(screen.getByText('Add 2 tools'))

  expect(alert).toHaveBeenCalledWith('Added to your shed', expect.stringContaining('2 tools'))
  expect(await screen.findByLabelText('Hammer, in Mississauga')).toBeTruthy()
  expect(screen.getByLabelText('Saw, in Mississauga')).toBeTruthy()
})

test('the AI finds the tools in one photo, asks first, and fills in the names for you to check', async () => {
  const identify = jest.requireMock('./submit').identifyTools as jest.Mock
  identify.mockClear()
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
  await render(<App />)
  await welcome()
  await fireEvent.press(screen.getByText('Add Tool'))
  await fireEvent.press(await screen.findByText('Several tools in one photo'))
  await fireEvent.press(await screen.findByText('Choose from library'))
  await fireEvent.press(await screen.findByText('Find the tools for me (AI)'))
  const ask = alert.mock.calls.find(c => c[0] === 'Let AI look at this photo?')![2] as { text: string; onPress?: () => void }[]
  await act(async () => { ask.find(b => b.text === 'Cancel')?.onPress?.() })
  expect(identify).not.toHaveBeenCalled()
  await act(async () => { ask.find(b => b.text === 'Send photo')?.onPress?.() })
  expect(identify).toHaveBeenCalledTimes(1)
  expect(alert).toHaveBeenCalledWith('Check the boxes', expect.stringContaining('2 tools'))
  await fireEvent.press(await screen.findByText('Make 2 tools'))
  expect(screen.getByDisplayValue('Cordless drill')).toBeTruthy()
  expect(screen.getByDisplayValue('Hammer')).toBeTruthy()
  expect(screen.getByText('AI suggests: DeWalt DCD771')).toBeTruthy()
  await fireEvent.changeText(screen.getByLabelText('Name of tool 2'), 'Claw hammer')
  await fireEvent.changeText(screen.getByLabelText('Add your first location'), 'Mississauga')
  await fireEvent.press(screen.getByText('Add location'))
  await fireEvent.press(screen.getByText('Add 2 tools'))
  expect(await screen.findByLabelText('Cordless drill, in Mississauga')).toBeTruthy()
  expect(screen.getByLabelText('Claw hammer, in Mississauga')).toBeTruthy()
})

test('the photo step can be skipped', async () => {
  await render(<App />)
  await welcome()
  await fireEvent.press(screen.getByText('Add Tool'))
  await fireEvent.press(await screen.findByText('Skip for now and enter details by hand'))
  expect(await screen.findByText('Tool details')).toBeTruthy()
})

test('lending a tool puts it on the Lending list, and returning it moves it to past loans', async () => {
  await render(<App />)
  await welcome()
  await addTool('Test saw')
  await fireEvent.press(await screen.findByLabelText('Test saw, in Mississauga'))
  await fireEvent.changeText(screen.getByLabelText('Who is borrowing it?'), 'Alex')
  await fireEvent.press(screen.getByRole('button', { name: 'Lend this tool' }))

  expect(await screen.findByText('BORROWER: ALEX')).toBeTruthy()
  expect(screen.getByText('On loan')).toBeTruthy()
  await fireEvent.press(screen.getByText('Mark returned'))
  expect(await screen.findByText('Past loans')).toBeTruthy()
  expect(screen.getByText('returned')).toBeTruthy()
})

test('a tool that is out on loan cannot be lent again for overlapping dates', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
  await render(<App />)
  await welcome()
  await addTool('Test saw')
  await fireEvent.press(await screen.findByLabelText('Test saw, in Mississauga'))
  await fireEvent.changeText(screen.getByLabelText('Who is borrowing it?'), 'Alex')
  await fireEvent.press(screen.getByRole('button', { name: 'Lend this tool' }))
  await fireEvent.press(screen.getByText('My Tools'))
  await fireEvent.press(await screen.findByLabelText('Test saw, in Mississauga'))
  await fireEvent.changeText(screen.getByLabelText('Who is borrowing it?'), 'Sam')
  await fireEvent.press(screen.getByRole('button', { name: 'Lend this tool' }))
  expect(alert).toHaveBeenCalledWith('Cannot lend this tool', expect.stringMatching(/overlap/))
})

test('the build number is shown on My Circle', async () => {
  await render(<App />)
  await welcome()
  await fireEvent.press(screen.getByText('My Circle'))
  expect(screen.getByText(/Build \d+/)).toBeTruthy()
})

test('inviting a neighbour opens Mail with the invitation, and it is still there after the app restarts', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true)
  const first = await render(<App />)
  await welcome()
  await fireEvent.press(screen.getByText('My Circle'))
  await fireEvent.changeText(screen.getByLabelText('Neighbour’s name'), 'Alex')
  await fireEvent.changeText(screen.getByLabelText('Email or mobile number'), 'alex@example.com')
  await fireEvent.press(screen.getByText('Send invitation'))
  expect(open).toHaveBeenCalledWith(expect.stringMatching(/^mailto:alex@example\.com\?subject=.*Hi%20Alex.*toolpool-site%2Fget\.html$/))
  expect(await screen.findByText('Alex · invited')).toBeTruthy()
  await first.unmount()

  await render(<App />)
  expect(await screen.findByText(/Good to see you, Rob/)).toBeTruthy()
  await fireEvent.press(screen.getByText('My Circle'))
  expect(await screen.findByText('Alex · invited')).toBeTruthy()
  await fireEvent.press(screen.getByLabelText('Add Alex to my circle'))
  expect(await screen.findByText('Alex · joined')).toBeTruthy()
  expect(screen.getByLabelText('Remove Alex from my circle')).toBeTruthy()
})

test('a bad contact is rejected and nothing is opened', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true)
  open.mockClear()
  await render(<App />)
  await welcome()
  await fireEvent.press(screen.getByText('My Circle'))
  await fireEvent.changeText(screen.getByLabelText('Neighbour’s name'), 'Alex')
  await fireEvent.changeText(screen.getByLabelText('Email or mobile number'), 'nope')
  await fireEvent.press(screen.getByText('Send invitation'))
  expect(alert).toHaveBeenCalledWith('Check the invitation', expect.stringMatching(/valid email/))
  expect(open).not.toHaveBeenCalled()
})

test('new tools are only sent for review after the person turns sharing on', async () => {
  const send = jest.requireMock('./submit').sendForReview as jest.Mock
  send.mockClear()
  jest.spyOn(Alert, 'alert').mockImplementation(() => {})
  await render(<App />)
  await welcome()
  await addTool('Drill')
  expect(send).not.toHaveBeenCalled()
})

test('with sharing turned on at the welcome screen, a new tool is sent for review', async () => {
  const send = jest.requireMock('./submit').sendForReview as jest.Mock
  send.mockClear()
  jest.spyOn(Alert, 'alert').mockImplementation(() => {})
  await render(<App />)
  await fireEvent(screen.getByLabelText('Share new tools with ToolPool for review'), 'valueChange', true)
  await welcome()
  await addTool('Saw')
  expect(send).toHaveBeenCalledTimes(1)
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ name: 'Saw', owner: 'Rob', location: 'Mississauga' }), 'Rob')
  await fireEvent.press(screen.getByText('My Circle'))
  await fireEvent(screen.getByLabelText('Share new tools with ToolPool for review'), 'valueChange', false)
  expect(screen.getByLabelText('Share new tools with ToolPool for review').props.value).toBe(false)
})

test('erasing all data returns to the welcome screen', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
  await render(<App />)
  await welcome()
  await fireEvent.press(screen.getByText('My Circle'))
  await fireEvent.press(screen.getByText('Erase all my data'))
  const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]
  await act(async () => { buttons.find(b => b.text === 'Erase everything')?.onPress?.() })
  expect(await screen.findByText('Get started')).toBeTruthy()
})
