import { useEffect, useState } from 'react'

/** Copies only a value already displayed in the current preview. */
export function CopyIntelValue({ value, label }: { value: string; label: string }) {
  const [message, setMessage] = useState('')
  useEffect(() => setMessage(''), [value])

  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(value)
      setMessage(`${label} copied.`)
    } catch {
      setMessage(`Could not copy ${label.toLowerCase()}. Select the text to copy it.`)
    }
  }

  return <span className="intel-copy">
    <button type="button" className="intel-copy-button" aria-label={`Copy ${label.toLowerCase()}`} onClick={() => void copy()}>Copy</button>
    {message ? <span role="status" className="intel-copy-message">{message}</span> : null}
  </span>
}
