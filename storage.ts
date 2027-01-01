import { Directory, File, Paths } from 'expo-file-system'
import { migrateSaved, parseSaved, toStored, type SavedState } from './rules'

// Everything is stored on this phone only, in the app's documents folder. App updates keep this folder.
const dataFile = () => new File(Paths.document, 'toolpool-data.json')
const photoDir = () => new Directory(Paths.document, 'photos')
const base = () => Paths.document.uri

export function loadSaved(): Partial<SavedState> {
  try {
    const file = dataFile()
    return file.exists ? migrateSaved(parseSaved(file.textSync(), base())) : {}
  } catch {
    return {}
  }
}

export function saveAll(state: Omit<SavedState, 'version'>) {
  try {
    const file = dataFile()
    if (!file.exists) file.create({ intermediates: true })
    file.writeSync(JSON.stringify(toStored(state, base())))
    prunePhotos(state.tools.flatMap(t => t.photos))
  } catch {
    // Saving is best effort; the app keeps working with what is in memory.
  }
}

// Copies freshly picked photos out of the temporary cache so they survive restarts and updates.
export function keepPhotos(uris: string[]) {
  try {
    const dir = photoDir()
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true })
    return uris.map((uri, i) => {
      if (uri.startsWith(dir.uri)) return uri
      try {
        const ext = (uri.split('?')[0].split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
        const copy = new File(dir, `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}.${ext}`)
        new File(uri).copySync(copy)
        return copy.uri
      } catch {
        return uri
      }
    })
  } catch {
    return uris
  }
}

function prunePhotos(inUse: string[]) {
  try {
    const dir = photoDir()
    if (!dir.exists) return
    const keep = new Set(inUse.filter(u => u.includes('/photos/')).map(u => decodeURIComponent(u.split('/').pop() ?? '')))
    for (const entry of dir.list()) if (entry instanceof File && !keep.has(decodeURIComponent(entry.uri.split('/').pop() ?? ''))) entry.delete()
  } catch {
    // Leftover files are harmless.
  }
}
