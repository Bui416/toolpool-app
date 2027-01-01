import { File } from 'expo-file-system'
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator'
import { IDENTIFY_URL, MAX_PHOTOS, parseSuggestions, REVIEW_URL, reviewPayload, type Suggestion, type Tool } from './rules'

// The key is supplied when the app is built (never stored in the code) and only lets the app hand tools to the review server.
const KEY = process.env.EXPO_PUBLIC_TOOLPOOL_KEY
const SEND_WIDTH = 1600

async function smallJpeg(uri: string) {
  const first = await manipulateAsync(uri, [], { compress: 0.7, format: SaveFormat.JPEG })
  if (first.width <= SEND_WIDTH) return first.uri
  return (await manipulateAsync(first.uri, [{ resize: { width: SEND_WIDTH } }], { compress: 0.7, format: SaveFormat.JPEG })).uri
}

// Sends one photo (only after the person agrees) and returns the tools the AI found, or null if it could not be done.
export async function identifyTools(uri: string): Promise<Suggestion[] | null> {
  if (!KEY) return null
  try {
    const photo = await new File(await smallJpeg(uri)).base64()
    const response = await fetch(IDENTIFY_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-toolpool-key': KEY },
      body: JSON.stringify({ consent: true, photo }),
      signal: AbortSignal.timeout(90000),
    })
    return response.ok ? parseSuggestions(await response.json()) : null
  } catch {
    return null
  }
}

// Best effort: the tool is already saved on the phone, so a failed send never blocks or alters anything.
export async function sendForReview(tool: Tool, submitter: string): Promise<boolean> {
  if (!KEY) return false
  try {
    const photos: string[] = []
    for (const uri of tool.photos.slice(0, MAX_PHOTOS)) photos.push(await new File(await smallJpeg(uri)).base64())
    const response = await fetch(REVIEW_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-toolpool-key': KEY },
      body: JSON.stringify(reviewPayload(tool, submitter, photos)),
      signal: AbortSignal.timeout(45000),
    })
    return response.ok
  } catch {
    return false
  }
}
