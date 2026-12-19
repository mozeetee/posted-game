import { useRef, useState } from 'react'
import { CropModal } from './ImageCrop'

export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = e => resolve(e.target.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

// Load a data URL into an <img>, failing (instead of hanging forever) when the
// browser can't decode it.
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('decode'))
    img.src = src
  })
}

const isHeic = file => /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name || '')

// Turn whatever the person picked into a sane JPEG data URL first: iPhone HEIC
// photos are converted (Chrome can't open them), and huge camera photos are
// shrunk so cropping is fast and phones don't run out of memory.
export async function prepareImageFile(file, maxDim = 2000) {
  let raw = await readFileAsDataUrl(file)
  let img
  try {
    img = await loadImage(raw)
  } catch {
    if (!isHeic(file)) throw new Error('unreadable')
    const { default: heic2any } = await import('heic2any')
    const out = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.9 })
    raw = await readFileAsDataUrl(Array.isArray(out) ? out[0] : out)
    img = await loadImage(raw)
  }
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.naturalWidth * scale)
  canvas.height = Math.round(img.naturalHeight * scale)
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.9)
}

export async function compressImage(dataUrl, maxDim = 900) {
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => {
      let { width, height } = img
      const scale = Math.min(1, maxDim / Math.max(width, height))
      width = Math.round(width * scale)
      height = Math.round(height * scale)
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d').drawImage(img, 0, 0, width, height)
      resolve(canvas.toDataURL('image/jpeg', 0.82))
    }
    img.src = dataUrl
  })
}

// Pass cropAspect (e.g. 1 for square) to require cropping to a fixed ratio before
// the image is saved — this guarantees the framing the host picks is exactly what
// players see everywhere the image is displayed. Omit it for images that are shown
// with objectFit:'contain' or as a full-bleed background, where cropping doesn't apply.
// Colors default to a light "paper" look that reads on the cream boutique
// theme; callers on a dark surface pass their own surface/text/border.
export function ImageUploadSlot({ label, hint, value, onChange, accentColor = '#ffd166', maxDim = 900, cropAspect = null,
  surface = '#fffdf7', text = '#5a4f45', textFaint = '#8a7d6e', border = null }) {
  const inputRef = useRef(null)
  const [cropSrc, setCropSrc] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function processFile(file) {
    if (!file) return
    if (!file.type.startsWith('image/') && !isHeic(file)) { setError("That file isn't a photo. Try a JPG or PNG."); return }
    setError(''); setBusy(true)
    try {
      const raw = await prepareImageFile(file)
      if (cropAspect) setCropSrc(raw)
      else onChange(await compressImage(raw, maxDim))
    } catch {
      setError("Sorry, that photo couldn't be opened. Try another one, or take a screenshot of it and upload the screenshot.")
    } finally {
      setBusy(false)
    }
  }

  function handleInput(e) { processFile(e.target.files?.[0]); e.target.value = '' }
  function handleDrop(e) { e.preventDefault(); processFile(e.dataTransfer.files?.[0]) }

  function handleCropConfirm(dataUrl) {
    setCropSrc(null)
    onChange(dataUrl)
  }

  return (
    <div style={{ marginBottom: 18 }}>
      <label style={{ display: 'block', fontSize: 10, letterSpacing: 2, color: textFaint, marginBottom: 6, fontWeight: 700 }}>
        {label}
      </label>
      {hint && <div style={{ fontSize: 11, color: textFaint, marginBottom: 8, lineHeight: 1.5 }}>{hint}</div>}
      {value ? (
        <div style={{ position: 'relative' }}>
          <img
            src={value}
            alt="uploaded"
            style={{
              width: '100%',
              ...(cropAspect ? { aspectRatio: String(cropAspect) } : { maxHeight: 200 }),
              objectFit: 'cover',
              borderRadius: 6,
              display: 'block',
              border: `1px solid ${accentColor}33`,
            }}
          />
          <div style={{ position: 'absolute', top: 8, right: 8, display: 'flex', gap: 6 }}>
            {cropAspect && <button onClick={() => setCropSrc(value)} style={miniBtn('#1a1a2e', '#ffd166')}>✂ Recrop</button>}
            <button onClick={() => inputRef.current?.click()} style={miniBtn('#1a1a2e', '#aaa')}>↺ Replace</button>
            <button onClick={() => onChange(null)} style={miniBtn('#2a0a0a', '#ff6b6b')}>✕ Remove</button>
          </div>
          <input ref={inputRef} type="file" accept="image/*,.heic,.heif" style={{ display: 'none' }} onChange={handleInput} />
        </div>
      ) : (
        <div
          style={{ border: `1.5px dashed ${border || accentColor + '77'}`, borderRadius: 8, padding: '22px 16px', textAlign: 'center', cursor: 'pointer', background: surface }}
          onClick={() => inputRef.current?.click()}
          onDragOver={e => e.preventDefault()}
          onDrop={handleDrop}
        >
          <div style={{ fontSize: 26, marginBottom: 6 }}>🖼️</div>
          <div style={{ fontSize: 13, color: text, fontWeight: 600 }}>{busy ? 'Opening your photo…' : 'Click to upload or drag & drop'}</div>
          <div style={{ fontSize: 11, color: textFaint, marginTop: 4 }}>Any photo, including iPhone photos{cropAspect ? ' · crop before saving' : ''}</div>
          <input ref={inputRef} type="file" accept="image/*,.heic,.heif" style={{ display: 'none' }} onChange={handleInput} />
        </div>
      )}
      {error && <div style={{ fontSize: 12, color: '#b8383b', marginTop: 8, lineHeight: 1.45 }}>{error}</div>}
      {cropSrc && (
        <CropModal imageSrc={cropSrc} aspect={cropAspect} maxDim={maxDim} onConfirm={handleCropConfirm} onCancel={() => setCropSrc(null)} />
      )}
    </div>
  )
}

function miniBtn(bg, color) {
  return { background: bg, border: 'none', color, fontSize: 11, padding: '4px 9px', borderRadius: 3, cursor: 'pointer', fontFamily: "'Courier New', monospace" }
}
