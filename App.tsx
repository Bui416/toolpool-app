import { StatusBar } from 'expo-status-bar'
import * as ImagePicker from 'expo-image-picker'
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator'
import appConfig from './app.json'
import React, { useEffect, useRef, useState } from 'react'
import { Alert, Image, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, useWindowDimensions, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { addBox, addLocation, addPhotos, areaOptions, boxFromDrag, canAct, categories, cropRect, day, filterTools, fitPhoto, inviteMessage, inviteUrl, MAX_PHOTOS, MAX_SPLIT, newLoan, removeLocation, saveBatch, saveTool, suggestionBoxes, validateInvite, validateMyName, validatePickedPhoto, wantsReview, type BorrowRequest, type Box, type Category, type Hint, type Invitation, type Location, type Point, type Status, type Tool } from './rules'
import { keepPhotos, loadSaved, saveAll } from './storage'
import { identifyTools, sendForReview } from './submit'

const green = '#183f31'
const accent = '#246447'
const cream = '#f5f6f0'
const muted = '#68776e'
const border = '#dfe7df'
const amber = '#9b6513'
const id = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`
type Tab = 'Explore' | 'My Tools' | 'Add Tool' | 'Lending' | 'My Circle'
const tabs: { name: Tab; icon: string }[] = [
  { name: 'Explore', icon: '⌂' }, { name: 'My Tools', icon: '⚒' }, { name: 'Add Tool', icon: '＋' },
  { name: 'Lending', icon: '▤' }, { name: 'My Circle', icon: '♧' },
]
const art: Record<Category, string> = { 'Power tools': '🛠️', Outdoor: '🧰', Garden: '🌱', 'Home & DIY': '🪜' }
const emptyTool = (owner = ''): Tool => ({ id: '', name: '', owner, category: 'Power tools', brand: '', model: '', condition: 'Good', description: '', accessories: '', photos: [], sharing: true, location: '' })

export default function App() {
  return <SafeAreaProvider><ToolPool/></SafeAreaProvider>
}

function ToolPool() {
  const [saved] = useState(loadSaved)
  const [me, setMe] = useState(saved.me ?? '')
  const [tools, setTools] = useState<Tool[]>(() => saved.tools?.map(t => ({ ...emptyTool(), ...t })) ?? [])
  const [locations, setLocations] = useState<Location[]>(saved.locations ?? [])
  const [requests, setRequests] = useState<BorrowRequest[]>(saved.requests ?? [])
  const [people, setPeople] = useState<string[]>(saved.people ?? [])
  const [tab, setTab] = useState<Tab>('Explore')
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<Tool | null>(null)
  const [splitting, setSplitting] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All')
  const [area, setArea] = useState('All')
  const [newPlace, setNewPlace] = useState('')
  const [borrower, setBorrower] = useState('')
  const [start, setStart] = useState(day())
  const [end, setEnd] = useState(day(7))
  const [welcomeName, setWelcomeName] = useState('')
  const [welcomeShare, setWelcomeShare] = useState(false)
  const [share, setShare] = useState<boolean | undefined>(saved.share)
  const [invite, setInvite] = useState('')
  const [contact, setContact] = useState('')
  const [invitations, setInvitations] = useState<Invitation[]>(saved.invitations ?? [])
  useEffect(() => { saveAll({ me, share, tools, locations, requests, people, invitations }) }, [me, share, tools, locations, requests, people, invitations])
  useEffect(() => {
    if (me && share === undefined) Alert.alert('Share new tools for review?', 'Would you like ToolPool to receive a copy of each new tool you add (its photos, name and details) so the ToolPool team can review it? Your location name is included; your contacts and invitations never are. You can change this any time in My Circle.', [
      { text: 'No thanks', onPress: () => setShare(false) },
      { text: 'Yes, share new tools', onPress: () => setShare(true) },
    ])
  }, [me, share])
  const tool = tools.find(t => t.id === selected)
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null)
  useEffect(() => { scrollRef.current?.scrollTo({ y: 0, animated: false }) }, [tab, selected, editing, splitting])
  const onLoan = (toolId: string) => requests.some(r => r.toolId === toolId && r.status === 'checked_out')
  const areas = areaOptions(tools)
  const activeArea = areas.some(a => a.toLowerCase() === area.toLowerCase()) ? area : 'All'
  const shown = filterTools(tools, query, filter, activeArea)
  const myLocations = locations.filter(l => l.owner === me)
  const placeCount = (name: string) => tools.filter(t => t.owner === me && t.location.toLowerCase() === name.toLowerCase()).length
  const navigate = (next: Tab) => { setTab(next); setSelected(null); setEditing(null); setSplitting(false) }
  const open = (item: Tool) => { setSelected(item.id); setBorrower(''); setStart(day()); setEnd(day(7)) }
  const welcome = () => {
    const result = validateMyName(welcomeName)
    if (result.error) return Alert.alert('Your name', result.error)
    setMe(result.name)
    setShare(welcomeShare)
  }
  const sendInvite = (i: Invitation) => {
    const message = inviteMessage(me, i.name)
    Linking.openURL(inviteUrl(i.method, i.contact, message, Platform.OS === 'android' ? 'android' : 'ios')).catch(() => Share.share({ message }).catch(() => Alert.alert('Could not open Messages or Mail', 'Open Messages or Mail yourself and send the invitation.')))
  }
  const addInvite = () => {
    const result = validateInvite(invite, contact, [me, ...people], invitations)
    if (result.error) return Alert.alert('Check the invitation', result.error)
    const next: Invitation = { id: id(), name: result.name, contact: result.contact, method: result.method, status: 'invited' }
    setInvitations(prev => [next, ...prev]); setInvite(''); setContact('')
    sendInvite(next)
  }
  const markJoined = (i: Invitation) => {
    setPeople(prev => prev.some(p => p.toLowerCase() === i.name.toLowerCase()) ? prev : [...prev, i.name])
    setInvitations(prev => prev.map(v => v.id === i.id ? { ...v, status: 'joined' } : v))
  }
  const eraseAll = () => Alert.alert('Erase all my data?', 'This permanently removes your name, tools, photos, locations, loans, circle and invitations from this phone. It cannot be undone.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Erase everything', style: 'destructive', onPress: () => { setTools([]); setLocations([]); setRequests([]); setPeople([]); setInvitations([]); setMe(''); setShare(undefined); setWelcomeName(''); setWelcomeShare(false); navigate('Explore') } },
  ])
  const addPlace = (raw: string) => {
    const result = addLocation(locations, me, raw, id())
    if (!result.error) setLocations(result.locations)
    else if (!result.name) Alert.alert('Check the location', result.error)
    return { name: result.name, error: result.error }
  }
  const removePlace = (place: Location) => {
    const result = removeLocation(locations, tools, me, place.id)
    if (result.error) return Alert.alert('Cannot remove location', result.error)
    Alert.alert('Remove location?', `Remove ${place.name}?`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => setLocations(result.locations) }])
  }
  const saveSplit = (items: { name: string; photo: string; hint?: Hint }[], location: string) => {
    const kept = items.map(i => ({ ...i, photo: keepPhotos([i.photo])[0] }))
    const result = saveBatch(tools, kept, me, id(), location, locations)
    if (result.error) return Alert.alert('Cannot add these tools', result.error)
    setTools(result.tools)
    navigate('My Tools')
    if (wantsReview(share)) kept.forEach(i => { sendForReview({ ...emptyTool(me), ...i.hint, name: i.name, photos: [i.photo], location }, me) })
    Alert.alert('Added to your shed', `${kept.length} ${kept.length === 1 ? 'tool is' : 'tools are'} now in your shed. Open any of them to add brand, model and more.`)
  }
  const save = (item: Tool) => {
    const photos = keepPhotos(item.photos)
    const result = saveTool(tools, { ...item, photos }, me, id(), locations)
    if (result.error) return Alert.alert('Cannot save tool', result.error)
    setTools(result.tools)
    navigate('My Tools')
    if (!item.id && wantsReview(share)) sendForReview({ ...item, photos, owner: me, location: result.tools[result.tools.length - 1].location }, me)
    if (!item.id) Alert.alert('Added to your shed', `${item.name.trim()} is now in your shed.`)
  }
  const remove = (item: Tool) => {
    if (item.owner !== me) return
    if (requests.some(r => r.toolId === item.id && ['pending', 'approved', 'checked_out'].includes(r.status))) return Alert.alert('Tool is on loan or booked', 'Mark it returned or cancel the booking before deleting it.')
    Alert.alert('Delete tool?', `Delete ${item.name}?`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { setTools(prev => prev.filter(t => t.id !== item.id)); setRequests(prev => prev.filter(r => r.toolId !== item.id)); setSelected(null) } }])
  }
  const lend = () => {
    const result = newLoan(tool, { toolId: tool?.id ?? '', borrower, start, end }, requests, day(), id())
    if (!result.request) return Alert.alert('Cannot lend this tool', result.error)
    const loan = result.request
    setRequests(prev => [loan, ...prev]); navigate('Lending')
  }
  const act = (r: BorrowRequest, action: string) => {
    const item = tools.find(t => t.id === r.toolId)
    if (!item || !canAct(r, item, me, action)) return Alert.alert('Action unavailable')
    const statuses: Record<string, Status> = { cancel: 'cancelled', pickup: 'checked_out', return: 'returned' }
    setRequests(prev => prev.map(item => item.id === r.id ? { ...item, status: statuses[action] } : item))
  }
  const card = (item: Tool) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`${item.name}${item.location ? `, in ${item.location}` : ''}`} onPress={() => open(item)} style={styles.toolCard}>
    <ToolImage tool={item}/><View style={styles.cardContent}><Text style={styles.eyebrow}>{item.category.toUpperCase()}</Text><Text style={styles.toolName}>{item.name}</Text><Text style={styles.place}>📍 {item.location || 'No location set'}</Text><Text style={[styles.badge, (!item.sharing || onLoan(item.id)) && styles.badgeAmber]}>{!item.sharing ? 'Not for lending' : onLoan(item.id) ? 'On loan' : 'Available'}</Text></View>
  </Pressable>
  const requestCard = (r: BorrowRequest) => {
    const item = tools.find(t => t.id === r.toolId)
    if (!item) return null
    const overdue = r.status === 'checked_out' && r.end < day()
    const label = overdue ? 'Overdue' : r.status === 'checked_out' ? 'On loan' : r.status === 'approved' ? 'Booked' : r.status
    return <View style={styles.panel} key={r.id}><View style={styles.rowBetween}><Text style={styles.eyebrow}>BORROWER: {r.borrower.toUpperCase()}</Text><Text style={[styles.badge, (overdue || r.status === 'approved' || r.status === 'checked_out') && styles.badgeAmber]}>{label}</Text></View><Text style={styles.toolName}>{item.name}</Text><Text style={styles.body}>📅  {r.start} to {r.end}</Text>{r.status === 'checked_out' && <Text style={styles.muted}>{overdue ? `Return date has passed. ${r.borrower} was due to return it on ${r.end}.` : `Due back ${r.end}`}</Text>}<View style={styles.actionRow}>
      {canAct(r, item, me, 'pickup') && <Button title="Mark picked up" onPress={() => act(r, 'pickup')}/>}
      {canAct(r, item, me, 'cancel') && <Button title="Cancel booking" secondary onPress={() => act(r, 'cancel')}/>}
      {canAct(r, item, me, 'return') && <Button title="Mark returned" onPress={() => act(r, 'return')}/>}
    </View></View>
  }
  if (!me) return <SafeAreaView style={styles.safe}><StatusBar style="light"/><View style={styles.header}><View><Text style={styles.logo}>⚒  toolpool</Text><Text style={styles.tagline}>GOOD NEIGHBOURS. GREAT TOOLS.</Text></View></View>
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets><Text style={styles.eyebrow}>WELCOME</Text><Text style={styles.title}>Your tool shed, in your pocket</Text><Text style={styles.subtitle}>Photograph your tools, note where they are kept and keep track of who borrows what. Your tools, loans and circle are stored on this phone.</Text><View style={styles.panel}><Field label="What should we call you?" value={welcomeName} onChangeText={setWelcomeName} placeholder="Your first name"/><View style={styles.rowBetween}><Text style={[styles.detail, { flex: 1 }]}>Share new tools with ToolPool for review</Text><Switch accessibilityLabel="Share new tools with ToolPool for review" value={welcomeShare} onValueChange={setWelcomeShare} trackColor={{ true: accent }}/></View><Text style={styles.footnote}>Optional and off by default. If you turn it on, each new tool you add is sent to the ToolPool team with its photos, name, details and location name so they can check and improve it. Your contacts and invitations are never sent. You can change this any time in My Circle.</Text><Button title="Get started" onPress={welcome}/></View></ScrollView></SafeAreaView>
  const lent = requests.filter(r => r.status === 'checked_out')
  const booked = requests.filter(r => r.status === 'approved')
  const past = requests.filter(r => r.status === 'returned' || r.status === 'cancelled')
  return <SafeAreaView style={styles.safe}><StatusBar style="light"/><View style={styles.header}><View><Text style={styles.logo}>⚒  toolpool</Text><Text style={styles.tagline}>GOOD NEIGHBOURS. GREAT TOOLS.</Text></View></View>
    <ScrollView ref={scrollRef} style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets>
      {tool ? <><Pressable accessibilityRole="button" onPress={() => setSelected(null)}><Text style={styles.back}>‹  Back to {tab}</Text></Pressable><View style={styles.panel}><Gallery key={tool.id} tool={tool}/><Text style={styles.eyebrow}>{tool.category.toUpperCase()}</Text><Text style={styles.title}>{tool.name}</Text><Text style={styles.place}>📍 {tool.location || 'No location set'}</Text><Text style={[styles.badge, (!tool.sharing || onLoan(tool.id)) && styles.badgeAmber]}>{!tool.sharing ? 'Not for lending' : onLoan(tool.id) ? 'On loan' : 'Available'}</Text><Text style={styles.sectionTitle}>About this tool</Text><Text style={styles.body}>{tool.description || 'No description provided.'}</Text><Text style={styles.detail}>Brand: <Text style={styles.body}>{tool.brand || 'Not specified'}</Text></Text><Text style={styles.detail}>Model: <Text style={styles.body}>{tool.model || 'Not specified'}</Text></Text><Text style={styles.detail}>Condition: <Text style={styles.body}>{tool.condition}</Text></Text><Text style={styles.detail}>Accessories: <Text style={styles.body}>{tool.accessories || 'None listed'}</Text></Text></View>
        <View style={styles.panel}><Text style={styles.sectionTitle}>Lend this tool</Text><Text style={styles.body}>Record who is borrowing it. Enter dates as YYYY-MM-DD. If the pickup date is today, it goes straight onto your Lending list as on loan.</Text><Field label="Who is borrowing it?" value={borrower} onChangeText={setBorrower} placeholder="e.g. Alex"/>{!!people.length && <View style={styles.wrap}>{people.map(p => <Pressable key={p} accessibilityRole="button" accessibilityLabel={`Lend to ${p}`} onPress={() => setBorrower(p)} style={[styles.chip, borrower === p && styles.chipSelected]}><Text style={[styles.chipText, borrower === p && styles.chipSelectedText]}>{p}</Text></Pressable>)}</View>}<Field label="Pickup date" value={start} onChangeText={setStart} placeholder={day()}/><Field label="Return date" value={end} onChangeText={setEnd} placeholder={day(7)}/><Button title="Lend this tool" onPress={lend} disabled={!tool.sharing}/>{!tool.sharing && <Text style={styles.muted}>Turn on "Available to lend" in Edit tool to lend this one.</Text>}</View>
        <View style={styles.panel}><Text style={styles.sectionTitle}>Your tool</Text><Button title="Edit tool" secondary onPress={() => { setEditing(tool); setSelected(null); setTab('Add Tool') }}/><Button title="Delete tool" secondary onPress={() => remove(tool)}/></View></> :
      tab === 'Explore' ? <><Text style={styles.eyebrow}>YOUR SHED</Text><Text style={styles.title}>Good to see you, {me} 👋</Text><Text style={styles.subtitle}>Good neighbours. Great tools. What will you make today?</Text><View style={styles.stats}><Stat value={tools.length} label="tools"/><Stat value={tools.filter(t => t.sharing && !onLoan(t.id)).length} label="available now"/><Stat value={tools.filter(t => onLoan(t.id)).length} label="on loan"/></View><Text style={styles.eyebrow}>YOUR TOOLS</Text><Text style={styles.sectionTitle}>Find a tool</Text><Text style={styles.body}>Search your shed by name, description or location.</Text><TextInput accessibilityLabel="Search tools" style={styles.input} placeholder="Search your tools..." placeholderTextColor={muted} value={query} onChangeText={setQuery}/><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>{['All', ...categories].map(c => <Pressable key={c} accessibilityRole="button" accessibilityState={{ selected: filter === c }} onPress={() => setFilter(c)} style={[styles.chip, filter === c && styles.chipSelected]}><Text style={[styles.chipText, filter === c && styles.chipSelectedText]}>{c === 'All' ? 'All tools' : c}</Text></Pressable>)}</ScrollView><Text style={styles.fieldLabel}>Where it is kept</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>{['All', ...areas].map(a => <Pressable key={a} accessibilityRole="button" accessibilityLabel={a === 'All' ? 'Any location' : `Location ${a}`} accessibilityState={{ selected: activeArea === a }} onPress={() => setArea(a)} style={[styles.chip, activeArea === a && styles.chipSelected]}><Text style={[styles.chipText, activeArea === a && styles.chipSelectedText]}>{a === 'All' ? 'Anywhere' : `📍 ${a}`}</Text></Pressable>)}</ScrollView>{shown.length ? shown.map(card) : tools.length ? <Empty text="No tools found. Try a different search, category or location."/> : <View style={styles.panel}><Text style={styles.sectionTitle}>Your shed is empty</Text><Text style={styles.body}>Add your first tool with a photo, then note where it is kept.</Text><Button title="Add your first tool" onPress={() => navigate('Add Tool')}/></View>}</> :
      tab === 'My Tools' ? <><PageHeading eyebrow="YOUR SHED" title="My tools" subtitle="Manage your tools and where they are kept."/><Button title="+ Add a tool" onPress={() => navigate('Add Tool')}/>{tools.filter(t => t.owner === me).length ? tools.filter(t => t.owner === me).map(card) : <Empty text="Your shed is empty. Add your first tool."/>}<View style={styles.panel}><Text style={styles.sectionTitle}>My locations</Text><Text style={styles.body}>Where your tools are kept, such as a town or area. Please never enter a street address.</Text>{myLocations.length ? myLocations.map(l => <View key={l.id} style={styles.member}><Text style={styles.memberName}>📍 {l.name}</Text><Text style={styles.muted}>{placeCount(l.name)} {placeCount(l.name) === 1 ? 'tool' : 'tools'}</Text><Pressable accessibilityRole="button" accessibilityLabel={`Remove ${l.name}`} onPress={() => removePlace(l)}><Text style={styles.link}>Remove</Text></Pressable></View>) : <Text style={styles.muted}>No locations yet. Add your first one below.</Text>}<Field label="Add a location" value={newPlace} onChangeText={setNewPlace} placeholder="e.g. Mississauga"/><Button title="Add location" onPress={() => { const result = addPlace(newPlace); if (!result.error) setNewPlace(''); else if (result.name) Alert.alert('Already added', result.error) }}/></View></> :
      tab === 'Add Tool' ? (splitting ? <><PageHeading eyebrow="ADD TO YOUR SHED" title="Several tools, one photo" subtitle="Draw a box around each tool."/><SplitPhoto locations={myLocations} onAddLocation={addPlace} onDone={saveSplit} onCancel={() => setSplitting(false)}/></> : <><PageHeading eyebrow="ADD TO YOUR SHED" title={editing ? 'Edit your tool' : 'Add a tool'} subtitle="A photo and a few details are all it takes."/><ToolForm key={`${me}-${editing?.id || 'new'}`} initial={editing || emptyTool(me)} locations={myLocations} onAddLocation={addPlace} onSave={save} onCancel={() => navigate('My Tools')} onSplit={() => setSplitting(true)}/></>) :
      tab === 'Lending' ? <><PageHeading eyebrow="KEEPING THINGS MOVING" title="Lending" subtitle="Who has your tools, and when they are due back."/><Text style={styles.sectionTitle}>Out on loan</Text>{lent.length ? lent.map(requestCard) : <Empty text="Nothing is out on loan. Open a tool and tap Lend this tool."/>}{!!booked.length && <><Text style={styles.sectionTitle}>Booked</Text>{booked.map(requestCard)}</>}{!!past.length && <><Text style={styles.sectionTitle}>Past loans</Text>{past.map(requestCard)}</>}<Text style={styles.footnote}>Due dates are shown in the app. ToolPool does not send reminders or messages.</Text></> :
      <><PageHeading eyebrow="BETTER TOGETHER" title="My circle" subtitle="The friends and neighbours you lend your tools to."/><View style={styles.panel}><Text style={styles.sectionTitle}>Your circle</Text><Text style={styles.body}>Invite someone below, then add them to your circle so you can pick their name when you lend a tool.</Text><View style={styles.member}><Text style={styles.memberAvatar}>{me[0]}</Text><View style={styles.memberText}><Text style={styles.memberNameInline}>{me} (you)</Text><Text style={styles.muted}>{myLocations.map(l => l.name).join(' · ') || 'No locations yet'}</Text></View></View>{people.map(m => <View key={m} style={styles.member}><Text style={styles.memberAvatar}>{m[0]}</Text><View style={styles.memberText}><Text style={styles.memberNameInline}>{m}</Text></View><Pressable accessibilityRole="button" accessibilityLabel={`Remove ${m} from my circle`} onPress={() => setPeople(prev => prev.filter(p => p !== m))}><Text style={styles.link}>Remove</Text></Pressable></View>)}{!people.length && <Text style={styles.muted}>No one has been added yet.</Text>}</View><View style={styles.panel}><Text style={styles.sectionTitle}>Invite a neighbour</Text><Text style={styles.body}>Enter their name and an email address or mobile number. Your Messages or Mail app opens with the invitation ready, and you press send. Their details stay on your phone.</Text><Field label="Neighbour’s name" value={invite} onChangeText={setInvite} placeholder="e.g. Alex"/><Field label="Email or mobile number" value={contact} onChangeText={setContact} placeholder="alex@example.com or 416 555 0123" keyboardType="email-address" autoCapitalize="none"/><Button title="Send invitation" onPress={addInvite}/>{invitations.map(i => <View key={i.id} style={styles.invite}><Text style={styles.memberName}>{i.name} · {i.status}</Text><Text style={styles.muted}>{i.method === 'email' ? '✉' : '💬'} {i.contact}</Text>{i.status === 'invited' && <View style={styles.inviteActions}><Pressable accessibilityRole="button" accessibilityLabel={`Send ${i.name} the invitation again`} onPress={() => sendInvite(i)}><Text style={styles.link}>Send again</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`Add ${i.name} to my circle`} onPress={() => markJoined(i)}><Text style={styles.link}>Add to my circle</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`Revoke invitation for ${i.name}`} onPress={() => setInvitations(prev => prev.map(v => v.id === i.id ? { ...v, status: 'revoked' } : v))}><Text style={styles.link}>Revoke</Text></Pressable></View>}</View>)}</View><View style={styles.notice}><Text style={styles.detail}>Your data</Text><Text style={styles.body}>Your tools, photos, loans, circle and invitations are stored on this phone and are kept when the app updates. There are no accounts, ads or tracking. Deleting the app erases what is on the phone.</Text><View style={styles.rowBetween}><Text style={[styles.detail, { flex: 1 }]}>Share new tools with ToolPool for review</Text><Switch accessibilityLabel="Share new tools with ToolPool for review" value={share === true} onValueChange={setShare} trackColor={{ true: accent }}/></View><Text style={styles.footnote}>When on, each new tool you add is sent to the ToolPool team with its photos, name, details and location name. Turning it off stops future sending. To have something already sent deleted, email the address on the support page.</Text><Button title="Erase all my data" secondary onPress={eraseAll}/><Text style={styles.footnote}>ToolPool · Build {appConfig.expo.ios.buildNumber}</Text></View></>}
    </ScrollView><View style={styles.bottomNav}>{tabs.map(t => <Pressable key={t.name} accessibilityRole="tab" accessibilityState={{ selected: tab === t.name }} onPress={() => navigate(t.name)} style={styles.navItem}><Text style={[styles.navIcon, tab === t.name && styles.navActive]}>{t.icon}</Text><Text style={[styles.navText, tab === t.name && styles.navActive]}>{t.name}</Text></Pressable>)}</View></SafeAreaView>
}

function ToolForm({ initial, locations, onAddLocation, onSave, onCancel, onSplit }: { initial: Tool; locations: Location[]; onAddLocation: (name: string) => { name: string; error: string }; onSave: (tool: Tool) => void; onCancel: () => void; onSplit: () => void }) {
  const [form, setForm] = useState<Tool>({ ...initial, location: initial.location || locations[0]?.name || '' })
  const [place, setPlace] = useState('')
  const [step, setStep] = useState<'photo' | 'details'>(!initial.id && !initial.photos.length ? 'photo' : 'details')
  const update = <K extends keyof Tool>(key: K, value: Tool[K]) => setForm(prev => ({ ...prev, [key]: value }))
  const photo = async (camera: boolean) => {
    const room = MAX_PHOTOS - form.photos.length
    if (room <= 0) return Alert.alert('Photo limit reached', `You can add up to ${MAX_PHOTOS} photos per tool. Remove one to add another.`)
    try {
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync()
        if (!permission.granted) return Alert.alert('Camera access needed', 'Allow camera access in Settings → ToolPool to take a photo.')
      }
      const options = { mediaTypes: ['images' as const], quality: 0.8, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode?.Compatible }
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: true, selectionLimit: room })
      if (result.canceled || !result.assets?.length) return
      const accepted: string[] = []
      const problems: string[] = []
      for (const image of result.assets) {
        let fileSize = image.fileSize
        if (fileSize == null) fileSize = (await (await fetch(image.uri)).blob()).size
        const problem = validatePickedPhoto({ mimeType: image.mimeType, fileName: image.fileName, uri: image.uri, fileSize })
        if (problem) problems.push(`${problem} (type: ${image.mimeType ?? 'unknown'})`)
        else accepted.push(image.uri)
      }
      if (problems.length) Alert.alert(accepted.length ? 'Some photos were skipped' : 'Cannot use this photo', problems[0])
      if (!accepted.length) return
      setForm(prev => ({ ...prev, photos: addPhotos(prev.photos, accepted).photos }))
      setStep('details')
    } catch (error) {
      Alert.alert('Photo unavailable', `The photo could not be opened. ${error instanceof Error ? error.message : ''}`.trim())
    }
  }
  const choosePhoto = () => Alert.alert('Add a photo', 'Where is the photo?', [
    { text: 'Take a photo', onPress: () => void photo(true) },
    { text: 'Choose from library', onPress: () => void photo(false) },
    { text: 'Cancel', style: 'cancel' },
  ])
  if (step === 'photo') return <View style={styles.panel}><Text style={styles.eyebrow}>STEP 1 OF 2</Text><Text style={styles.sectionTitle}>Start with a photo</Text><Text style={styles.body}>Take or choose photos of the tool (up to {MAX_PHOTOS}). They are saved on this phone.</Text><Pressable accessibilityRole="button" accessibilityLabel="Add a photo of this tool" onPress={choosePhoto} style={styles.photoPlaceholder}><Text style={styles.photoIcon}>▧</Text><Text style={styles.photoPrompt}>Tap to add a photo</Text><Text style={styles.muted}>JPEG, PNG, WebP, HEIC or GIF · 5 MB maximum</Text></Pressable><Button title="Take a photo" onPress={() => void photo(true)}/><Button title="Choose from library" secondary onPress={() => void photo(false)}/><Button title="Several tools in one photo" secondary onPress={onSplit}/><Pressable accessibilityRole="button" onPress={() => setStep('details')} style={styles.skip}><Text style={styles.link}>Skip for now and enter details by hand</Text></Pressable><Button title="Cancel" secondary onPress={onCancel}/></View>
  return <View style={styles.panel}>{!form.id && <Text style={styles.eyebrow}>STEP 2 OF 2</Text>}<Text style={styles.sectionTitle}>Tool details</Text><Text style={styles.body}>{form.id ? 'Update the details of your tool.' : 'Add the details of your tool. It goes into your shed.'}</Text>{form.photos.length ? <View style={styles.wrap}>{form.photos.map((uri, i) => <View key={uri} style={styles.thumbWrap}><Image source={{ uri }} style={styles.thumbImage} resizeMode="contain" accessibilityLabel={`Selected tool photo ${i + 1}`}/>{i === 0 && <Text style={styles.coverTag}>COVER</Text>}<Pressable accessibilityRole="button" accessibilityLabel={`Remove photo ${i + 1}`} onPress={() => setForm(prev => ({ ...prev, photos: prev.photos.filter(p => p !== uri) }))} style={styles.thumbRemove}><Text style={styles.thumbRemoveText}>✕</Text></Pressable></View>)}</View> : <Pressable accessibilityRole="button" accessibilityLabel="Add a photo of this tool" onPress={choosePhoto} style={styles.photoPlaceholder}><Text style={styles.photoIcon}>▧</Text><Text style={styles.photoPrompt}>Tap to add a photo</Text><Text style={styles.muted}>JPEG, PNG, WebP, HEIC or GIF · 5 MB maximum</Text></Pressable>}<Text style={styles.muted}>{form.photos.length} of {MAX_PHOTOS} photos. The first photo is the cover.</Text><View style={styles.actionRow}><Button title={form.photos.length ? 'Add more photos' : 'Choose photos'} secondary onPress={() => void photo(false)}/><Button title="Use camera" secondary onPress={() => void photo(true)}/></View>
    <Field label="Tool name *" value={form.name} onChangeText={v => update('name', v)} placeholder="e.g. Cordless drill"/><Text style={styles.fieldLabel}>Location *</Text><Text style={styles.muted}>Where this tool is kept, such as a town or area. Never a street address.</Text><View style={styles.wrap}>{locations.map(l => <Pressable key={l.id} accessibilityRole="button" accessibilityState={{ selected: form.location.toLowerCase() === l.name.toLowerCase() }} onPress={() => update('location', l.name)} style={[styles.chip, form.location.toLowerCase() === l.name.toLowerCase() && styles.chipSelected]}><Text style={[styles.chipText, form.location.toLowerCase() === l.name.toLowerCase() && styles.chipSelectedText]}>📍 {l.name}</Text></Pressable>)}</View><Field label={locations.length ? 'Or add a new location' : 'Add your first location'} value={place} onChangeText={setPlace} placeholder="e.g. Blue Mountain"/><Button title="Add location" secondary onPress={() => { const result = onAddLocation(place); if (result.name) { update('location', result.name); setPlace('') } }}/>
    <Field label="Brand" value={form.brand} onChangeText={v => update('brand', v)}/><Field label="Model" value={form.model} onChangeText={v => update('model', v)}/><Text style={styles.fieldLabel}>Category</Text><View style={styles.wrap}>{categories.map(c => <Pressable key={c} accessibilityRole="button" accessibilityState={{ selected: form.category === c }} onPress={() => update('category', c)} style={[styles.chip, form.category === c && styles.chipSelected]}><Text style={[styles.chipText, form.category === c && styles.chipSelectedText]}>{c}</Text></Pressable>)}</View><Text style={styles.fieldLabel}>Condition</Text><View style={styles.wrap}>{['Like new', 'Good', 'Well used'].map(c => <Pressable key={c} accessibilityRole="button" accessibilityState={{ selected: form.condition === c }} onPress={() => update('condition', c)} style={[styles.chip, form.condition === c && styles.chipSelected]}><Text style={[styles.chipText, form.condition === c && styles.chipSelectedText]}>{c}</Text></Pressable>)}</View><Field label="Description" value={form.description} onChangeText={v => update('description', v)} multiline/><Field label="Accessories" value={form.accessories} onChangeText={v => update('accessories', v)}/><View style={styles.rowBetween}><Text style={styles.detail}>Available to lend</Text><Switch accessibilityLabel="Available to lend" value={form.sharing} onValueChange={v => update('sharing', v)} trackColor={{ true: accent }}/></View><Button title={form.id ? 'Save changes' : 'Add tool'} onPress={() => onSave(form)}/><Button title="Cancel" secondary onPress={onCancel}/>
  </View>
}
type Picked = { uri: string; width: number; height: number }
async function pickOne(camera: boolean): Promise<Picked | null> {
  try {
    if (camera) {
      const permission = await ImagePicker.requestCameraPermissionsAsync()
      if (!permission.granted) { Alert.alert('Camera access needed', 'Allow camera access in Settings → ToolPool to take a photo.'); return null }
    }
    const options = { mediaTypes: ['images' as const], quality: 0.9, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode?.Compatible }
    const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: false })
    if (result.canceled || !result.assets?.length) return null
    const image = result.assets[0]
    let fileSize = image.fileSize
    if (fileSize == null) fileSize = (await (await fetch(image.uri)).blob()).size
    const problem = validatePickedPhoto({ mimeType: image.mimeType, fileName: image.fileName, uri: image.uri, fileSize })
    if (problem) { Alert.alert('Cannot use this photo', `${problem} (type: ${image.mimeType ?? 'unknown'})`); return null }
    // Re-saving applies the camera's rotation and turns HEIC into JPEG, so the picture on screen matches the pixels that get cropped.
    const upright = await manipulateAsync(image.uri, [], { compress: 0.9, format: SaveFormat.JPEG })
    return { uri: upright.uri, width: upright.width, height: upright.height }
  } catch (error) {
    Alert.alert('Photo unavailable', `The photo could not be opened. ${error instanceof Error ? error.message : ''}`.trim())
    return null
  }
}

function SplitPhoto({ locations, onAddLocation, onDone, onCancel }: { locations: Location[]; onAddLocation: (name: string) => { name: string; error: string }; onDone: (items: { name: string; photo: string; hint?: Hint }[], location: string) => void; onCancel: () => void }) {
  const { width: screen } = useWindowDimensions()
  const [photo, setPhoto] = useState<Picked | null>(null)
  const [boxes, setBoxes] = useState<Box[]>([])
  const [drag, setDrag] = useState<{ a: Point; b: Point } | null>(null)
  const dragRef = useRef<{ a: Point; b: Point } | null>(null)
  const [crops, setCrops] = useState<string[] | null>(null)
  const [names, setNames] = useState<string[]>([])
  const [hints, setHints] = useState<(Hint | undefined)[]>([])
  const [finding, setFinding] = useState(false)
  const [location, setLocation] = useState(locations[0]?.name ?? '')
  const [place, setPlace] = useState('')
  const [busy, setBusy] = useState(false)
  const shown = photo ? fitPhoto(photo, Math.max(200, Math.min(screen, 700) - 72), 460) : { width: 0, height: 0 }
  const point = (e: { nativeEvent: { locationX: number; locationY: number } }): Point => ({ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY })
  const choose = async (camera: boolean) => {
    const picked = await pickOne(camera)
    if (picked) { setPhoto(picked); setBoxes([]); setCrops(null); setNames([]); setHints([]) }
  }
  const find = async () => {
    if (!photo) return
    setFinding(true)
    const found = await identifyTools(photo.uri)
    setFinding(false)
    if (!found) return Alert.alert('Could not look at the photo', 'Check your connection and try again, or draw the boxes yourself.')
    const placed = suggestionBoxes(found, shown)
    if (!placed.length) return Alert.alert('No tools found', 'The AI did not spot any tools. Draw the boxes yourself.')
    setBoxes(placed)
    Alert.alert('Check the boxes', `The AI found ${placed.length} ${placed.length === 1 ? 'tool' : 'tools'}. Check that each box sits on one tool. Use Undo or Clear to fix them, and draw any it missed.`)
  }
  const askFind = () => Alert.alert('Let AI look at this photo?', 'This sends the photo over an encrypted connection to the ToolPool server, which asks an AI service (Microsoft Azure OpenAI) to find the tools in it and suggest their names. The photo is not kept. You can cancel and draw the boxes yourself instead.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Send photo', onPress: () => void find() },
  ])
  const crop = async () => {
    if (!photo) return
    setBusy(true)
    try {
      const made: string[] = []
      for (const box of boxes) {
        const result = await manipulateAsync(photo.uri, [{ crop: cropRect(box, shown, photo) }], { compress: 0.85, format: SaveFormat.JPEG })
        made.push(result.uri)
      }
      setCrops(made); setNames(boxes.map(b => b.hint?.name ?? '')); setHints(boxes.map(b => b.hint))
    } catch (error) {
      Alert.alert('Could not crop the photo', error instanceof Error ? error.message : 'Please try again.')
    }
    setBusy(false)
  }
  if (!photo) return <View style={styles.panel}><Text style={styles.sectionTitle}>Start with one photo</Text><Text style={styles.body}>Take or choose a photo with several tools in it. Next ToolPool makes a separate entry with its own cropped photo for every tool (up to {MAX_SPLIT}). You can draw a box around each tool yourself, or choose to let an AI find them for you. Nothing leaves this phone unless you choose the AI option.</Text><Button title="Take a photo" onPress={() => void choose(true)}/><Button title="Choose from library" secondary onPress={() => void choose(false)}/><Button title="Cancel" secondary onPress={onCancel}/></View>
  if (!crops) return <View style={styles.panel}>
    <Text style={styles.sectionTitle}>Draw a box around each tool</Text>
    <Text style={styles.body}>Drag your finger on the photo from one corner of a tool to the opposite corner. Draw one box per tool, or let the AI find them. {boxes.length ? `${boxes.length} of ${MAX_SPLIT} drawn.` : ''}</Text>
    <Button title={finding ? 'Looking at the photo…' : 'Find the tools for me (AI)'} disabled={finding || busy} onPress={askFind}/>
    <View accessibilityLabel="Photo. Drag to draw a box around each tool." style={[styles.splitArea, { width: shown.width, height: shown.height }]}
      onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
      onResponderGrant={e => { const p = point(e); dragRef.current = { a: p, b: p }; setDrag(dragRef.current) }}
      onResponderMove={e => { if (dragRef.current) { dragRef.current = { ...dragRef.current, b: point(e) }; setDrag(dragRef.current) } }}
      onResponderRelease={() => { const d = dragRef.current; dragRef.current = null; setDrag(null); if (d) setBoxes(prev => addBox(prev, boxFromDrag(d.a, d.b, shown.width, shown.height))) }}>
      <Image source={{ uri: photo.uri }} style={{ width: shown.width, height: shown.height }} pointerEvents="none"/>
      {boxes.map((b, i) => <View key={i} pointerEvents="none" style={[styles.splitBox, { left: b.x, top: b.y, width: b.w, height: b.h }]}><Text style={styles.splitNumber}>{i + 1}</Text></View>)}
      {drag && (() => { const live = { x: Math.min(drag.a.x, drag.b.x), y: Math.min(drag.a.y, drag.b.y), w: Math.abs(drag.a.x - drag.b.x), h: Math.abs(drag.a.y - drag.b.y) }; return <View pointerEvents="none" style={[styles.splitBox, styles.splitLive, { left: live.x, top: live.y, width: live.w, height: live.h }]}/> })()}
    </View>
    <View style={styles.actionRow}><Button title="Undo last box" secondary disabled={!boxes.length} onPress={() => setBoxes(prev => prev.slice(0, -1))}/><Button title="Clear boxes" secondary disabled={!boxes.length} onPress={() => setBoxes([])}/></View>
    <Button title={busy ? 'Cropping…' : boxes.length ? `Make ${boxes.length} ${boxes.length === 1 ? 'tool' : 'tools'}` : 'Draw at least one box'} disabled={!boxes.length || busy} onPress={() => void crop()}/>
    <Button title="Choose a different photo" secondary onPress={() => { setPhoto(null); setBoxes([]) }}/>
    <Button title="Cancel" secondary onPress={onCancel}/>
  </View>
  return <View style={styles.panel}>
    <Text style={styles.sectionTitle}>Name your tools</Text>
    <Text style={styles.body}>Each tool gets its own cropped photo. Give every one a name. You can add brand, model and more later by opening the tool.</Text>
    {crops.map((uri, i) => <View key={uri} style={styles.splitRow}><Image source={{ uri }} style={styles.splitThumb} resizeMode="contain" accessibilityLabel={`Cropped photo ${i + 1}`}/><View style={styles.splitName}><Field label={`Name of tool ${i + 1}`} value={names[i] ?? ''} onChangeText={v => setNames(prev => prev.map((n, j) => j === i ? v : n))} placeholder="e.g. Hammer"/>{(hints[i]?.brand || hints[i]?.model) ? <Text style={styles.muted}>AI suggests: {[hints[i]?.brand, hints[i]?.model].filter(Boolean).join(' ')}</Text> : null}</View></View>)}
    <Text style={styles.fieldLabel}>Where these tools are kept *</Text>
    <View style={styles.wrap}>{locations.map(l => <Pressable key={l.id} accessibilityRole="button" accessibilityState={{ selected: location.toLowerCase() === l.name.toLowerCase() }} onPress={() => setLocation(l.name)} style={[styles.chip, location.toLowerCase() === l.name.toLowerCase() && styles.chipSelected]}><Text style={[styles.chipText, location.toLowerCase() === l.name.toLowerCase() && styles.chipSelectedText]}>📍 {l.name}</Text></Pressable>)}</View>
    <Field label={locations.length ? 'Or add a new location' : 'Add your first location'} value={place} onChangeText={setPlace} placeholder="e.g. Blue Mountain"/>
    <Button title="Add location" secondary onPress={() => { const result = onAddLocation(place); if (result.name) { setLocation(result.name); setPlace('') } }}/>
    <Button title={`Add ${crops.length} ${crops.length === 1 ? 'tool' : 'tools'}`} onPress={() => onDone(crops.map((photoUri, i) => ({ name: names[i] ?? '', photo: photoUri, hint: hints[i] })), location)}/>
    <Button title="Back to the boxes" secondary onPress={() => setCrops(null)}/>
  </View>
}

function Button({ title, onPress, secondary, disabled }: { title: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) { return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.button, secondary && styles.secondary, disabled && styles.disabled]}><Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text></Pressable> }
function Field({ label, value, onChangeText, placeholder, multiline, keyboardType, autoCapitalize }: { label: string; value: string; onChangeText: (value: string) => void; placeholder?: string; multiline?: boolean; keyboardType?: 'default' | 'email-address'; autoCapitalize?: 'none' | 'sentences' }) { return <View><Text style={styles.fieldLabel}>{label}</Text><TextInput accessibilityLabel={label} style={[styles.input, multiline && styles.multiline]} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={muted} multiline={multiline} keyboardType={keyboardType} autoCapitalize={autoCapitalize} autoCorrect={keyboardType ? false : undefined}/></View> }
function usePhotoRatio(uri?: string) {
  const [ratio, setRatio] = useState<number | undefined>()
  useEffect(() => {
    setRatio(undefined)
    if (!uri) return
    let live = true
    try { Image.getSize(uri, (w, h) => { if (live && w > 0 && h > 0) setRatio(w / h) }, () => {}) } catch { /* the default shape is used */ }
    return () => { live = false }
  }, [uri])
  return ratio
}
function ToolImage({ tool, large, index = 0 }: { tool: Tool; large?: boolean; index?: number }) {
  const uri = tool.photos[index]
  const ratio = usePhotoRatio(large ? uri : undefined)
  // The whole photo is always shown: the big picture takes the photo's own shape, and cards letterbox it.
  const shape = large ? (uri ? { aspectRatio: Math.min(1.6, Math.max(0.6, ratio ?? 4 / 3)) } : { height: 240 }) : undefined
  return <View style={[styles.image, large && styles.largeImage, shape]}>{uri ? <Image source={{ uri }} style={styles.fullImage} resizeMode="contain" accessibilityLabel={tool.name}/> : <><Text style={styles.imageEmoji}>{art[tool.category]}</Text><Text style={styles.imageCaption}>NO PHOTO YET</Text></>}</View>
}
function Gallery({ tool }: { tool: Tool }) {
  const [index, setIndex] = useState(0)
  const current = Math.min(index, Math.max(0, tool.photos.length - 1))
  return <View><ToolImage tool={tool} large index={current}/>{tool.photos.length > 1 && <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.thumbRow}>{tool.photos.map((uri, i) => <Pressable key={uri} accessibilityRole="button" accessibilityLabel={`Show photo ${i + 1} of ${tool.photos.length}`} accessibilityState={{ selected: i === current }} onPress={() => setIndex(i)} style={[styles.thumbSmall, i === current && styles.thumbSelected]}><Image source={{ uri }} style={styles.fullImage} resizeMode="contain"/></Pressable>)}</ScrollView>}</View>
}
function Stat({ value, label }: { value: number; label: string }) { return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View> }
function PageHeading({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle: string }) { return <View style={styles.heading}><Text style={styles.eyebrow}>{eyebrow}</Text><Text style={styles.title}>{title}</Text><Text style={styles.subtitle}>{subtitle}</Text></View> }
function Empty({ text }: { text: string }) { return <View style={styles.panel}><Text style={styles.body}>{text}</Text></View> }

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: green }, header: { paddingHorizontal: 20, paddingVertical: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  logo: { color: 'white', fontSize: 24, fontWeight: '800', letterSpacing: -1 }, tagline: { color: '#ceded3', fontSize: 8, fontWeight: '700', letterSpacing: 1, marginTop: 2 },
  screen: { flex: 1, backgroundColor: cream }, content: { padding: 18, paddingBottom: 36 },
  title: { color: green, fontSize: 30, fontWeight: '800', letterSpacing: -1, marginTop: 6, marginBottom: 8 }, subtitle: { color: muted, fontSize: 15, lineHeight: 22, marginBottom: 18 },
  eyebrow: { color: accent, fontSize: 10, fontWeight: '800', letterSpacing: 1 }, heading: { marginBottom: 8 }, sectionTitle: { color: green, fontSize: 21, fontWeight: '800', marginTop: 16, marginBottom: 8 },
  body: { color: '#52645a', fontSize: 14, lineHeight: 21, marginBottom: 10 }, muted: { color: muted, fontSize: 12, lineHeight: 18 }, detail: { color: green, fontSize: 14, fontWeight: '700', marginVertical: 5 },
  stats: { flexDirection: 'row', backgroundColor: 'white', borderColor: border, borderWidth: 1, borderRadius: 16, marginBottom: 30, paddingVertical: 18 }, stat: { flex: 1, alignItems: 'center' }, statValue: { color: green, fontSize: 24, fontWeight: '800' }, statLabel: { color: muted, fontSize: 11 },
  input: { borderWidth: 1, borderColor: border, backgroundColor: 'white', borderRadius: 10, padding: 13, color: green, fontSize: 15, marginVertical: 8 }, multiline: { minHeight: 80, textAlignVertical: 'top' },
  filters: { gap: 8, paddingVertical: 10, paddingBottom: 18 }, wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 8 }, chip: { backgroundColor: 'white', borderColor: border, borderWidth: 1, borderRadius: 25, paddingHorizontal: 14, paddingVertical: 9 }, chipSelected: { backgroundColor: green, borderColor: green }, chipText: { color: green, fontSize: 12, fontWeight: '600' }, chipSelectedText: { color: 'white' },
  toolCard: { backgroundColor: 'white', borderColor: border, borderWidth: 1, borderRadius: 16, overflow: 'hidden', marginBottom: 14 }, image: { height: 190, backgroundColor: '#e9eee4', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, largeImage: { height: undefined, width: '100%', borderRadius: 12, marginBottom: 18 }, fullImage: { width: '100%', height: '100%' }, imageEmoji: { fontSize: 70 }, imageCaption: { color: muted, fontSize: 9, fontWeight: '700', letterSpacing: 1, marginTop: 10 },
  cardContent: { padding: 16 }, toolName: { color: green, fontSize: 18, fontWeight: '800', marginVertical: 8 }, rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }, badge: { alignSelf: 'flex-start', color: accent, backgroundColor: '#e8f4e9', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, overflow: 'hidden', fontSize: 11, fontWeight: '700', textTransform: 'capitalize' }, badgeAmber: { color: amber, backgroundColor: '#fff3d9' },
  panel: { backgroundColor: 'white', borderColor: border, borderWidth: 1, borderRadius: 16, padding: 18, marginBottom: 14 }, button: { backgroundColor: accent, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', marginVertical: 5 }, buttonText: { color: 'white', fontWeight: '700', fontSize: 13 }, secondary: { backgroundColor: 'white', borderWidth: 1, borderColor: border }, secondaryText: { color: green }, disabled: { opacity: 0.5 }, actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 6 },
  fieldLabel: { color: green, fontSize: 12, fontWeight: '700', marginTop: 14 }, photoPlaceholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: cream, borderRadius: 12, minHeight: 130, marginVertical: 10 }, photoIcon: { fontSize: 36, color: accent }, photoPrompt: { color: green, fontWeight: '700', fontSize: 15, marginTop: 6, marginBottom: 4 }, formImage: { height: 200, borderRadius: 12, marginVertical: 10 },
  thumbWrap: { width: 96, height: 96, marginRight: 8, marginBottom: 8 }, thumbImage: { width: 96, height: 96, borderRadius: 10, backgroundColor: '#e9eee4' }, coverTag: { position: 'absolute', left: 4, bottom: 4, backgroundColor: green, color: 'white', fontSize: 9, fontWeight: '700', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  thumbRemove: { position: 'absolute', top: 4, right: 4, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' }, thumbRemoveText: { color: 'white', fontSize: 14, fontWeight: '700' },
  thumbRow: { marginTop: -8, marginBottom: 14 },
  splitArea: { alignSelf: 'center', backgroundColor: '#e9eee4', borderRadius: 6, overflow: 'hidden', marginVertical: 10 }, splitBox: { position: 'absolute', borderColor: '#f2b632', borderWidth: 3, backgroundColor: 'rgba(242,182,50,0.18)' }, splitLive: { borderColor: 'white', borderStyle: 'dashed' }, splitNumber: { position: 'absolute', top: 0, left: 0, backgroundColor: '#f2b632', color: green, fontWeight: '800', fontSize: 13, paddingHorizontal: 6, paddingVertical: 1 },
  splitRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6 }, splitThumb: { width: 84, height: 84, borderRadius: 10, backgroundColor: '#e9eee4' }, splitName: { flex: 1 }, thumbSmall: { width: 64, height: 64, borderRadius: 8, overflow: 'hidden', marginRight: 8, borderWidth: 2, borderColor: 'transparent', backgroundColor: '#e9eee4' }, thumbSelected: { borderColor: accent },
  back: { color: accent, fontWeight: '700', marginBottom: 16 }, member: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopColor: border, borderTopWidth: 1 }, memberAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#e8f4e9', color: accent, textAlign: 'center', overflow: 'hidden', paddingTop: 8, fontWeight: '700' }, memberName: { flex: 1, color: green, fontWeight: '600' }, memberText: { flex: 1 }, memberNameInline: { color: green, fontWeight: '600' }, invite: { paddingVertical: 12, borderTopColor: border, borderTopWidth: 1, marginTop: 4 }, inviteActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, marginTop: 8 }, link: { color: accent, textDecorationLine: 'underline' }, notice: { backgroundColor: '#e8efe7', padding: 18, borderRadius: 16 }, footnote: { color: muted, fontSize: 12, lineHeight: 18, marginVertical: 12 },
  place: { color: accent, fontSize: 12, fontWeight: '600', marginBottom: 10 }, skip: { alignSelf: 'center', paddingVertical: 14 }, ownerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 }, avatarSmall: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#e8f4e9', color: accent, textAlign: 'center', overflow: 'hidden', fontSize: 11, fontWeight: '700', paddingTop: 3 },
  bottomNav: { backgroundColor: 'white', flexDirection: 'row', borderTopWidth: 1, borderColor: border, paddingTop: 8, paddingBottom: 6 }, navItem: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 54 }, navIcon: { color: muted, fontSize: 22, lineHeight: 25 }, navText: { color: muted, fontSize: 9, marginTop: 3 }, navActive: { color: accent, fontWeight: '800' },
})
