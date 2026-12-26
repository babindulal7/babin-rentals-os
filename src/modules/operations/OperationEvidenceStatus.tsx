import { useEffect, useRef, useState, useId } from 'react'
import { Button } from '../../components/ui/Page'
import Icon from '../../components/ui/Icon'
import { useAuth } from '../../lib/auth'
import { compressEvidencePhoto, DAMAGE_PHOTO_MAX_BYTES, STANDARD_PHOTO_MAX_BYTES } from '../../lib/imageCompression'
import { uploadEvidencePhoto, type SessionStage, type StoredEvidencePhotoResult } from '../../lib/evidenceStorage'
import { generateClientUuid } from '../../lib/dataAccess'
import type { useOperationEvidence } from './useOperationEvidence'
import type { Database } from '../../types/supabase'

type EvidenceCategory = Database['public']['Enums']['evidence_category']

export interface OperationEvidenceStatusProps {
  status: ReturnType<typeof useOperationEvidence>
  id?: string
  bookingId?: string | null
  stage?: SessionStage
  itemId?: string | null
  /** Accessible name for a specific damaged unit, without showing other units' totals. */
  itemLabel?: string
  category?: EvidenceCategory
  sessionId?: string | null
  /** Receives the saved photo, so a caller can link it later (quantity damage, 0345). */
  onPhotoUploaded?: (saved?: StoredEvidencePhotoResult) => void
  /** Replaces the saved-photo count line, for a caller that counts its own photos. */
  savedText?: string
}

export function OperationEvidenceStatus({
  status,
  id,
  bookingId,
  stage = 'Packing',
  itemId,
  itemLabel,
  category = 'Inspection',
  sessionId,
  onPhotoUploaded,
  savedText,
}: OperationEvidenceStatusProps) {
  const inputId = useId()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { user } = useAuth()

  useEffect(() => {
    return () => {
      if (successTimerRef.current) {
        clearTimeout(successTimerRef.current)
        successTimerRef.current = null
      }
    }
  }, [])

  const scheduleSuccessClear = () => {
    if (successTimerRef.current) clearTimeout(successTimerRef.current)
    successTimerRef.current = setTimeout(() => {
      successTimerRef.current = null
      setUploadSuccessMessage(null)
    }, 5000)
  }

  const [isUploading, setIsUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<string | null>(null)
  const [uploadSuccessMessage, setUploadSuccessMessage] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [retryPayload, setRetryPayload] = useState<{
    file: Blob
    filename: string
    clientUuid: string
  } | null>(null)

  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    if (files.length === 0) return

    if (!bookingId) {
      setUploadError('Booking ID is missing. Cannot attach evidence.')
      return
    }

    const userId = user?.id
    if (!userId) {
      setUploadError('You must be signed in to upload evidence.')
      return
    }

    setIsUploading(true)
    setUploadError(null)

    const isDamage = stage === 'Damage' || category === 'Damage'
    const maxBytes = isDamage ? DAMAGE_PHOTO_MAX_BYTES : STANDARD_PHOTO_MAX_BYTES

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        throw new Error('You are offline. This photo was not saved — take it again when you are back online.')
      }

      for (let i = 0; i < files.length; i++) {
        const file = files[i]!
        setUploadProgress(
          files.length > 1
            ? `Compressing photo ${i + 1} of ${files.length} on device…`
            : 'Compressing photo on device…',
        )

        // Device compression (W27): damage <= 10MB, others <= 3MB, EXIF stripped, HEIC converted
        const compressed = await compressEvidencePhoto(file, { isDamage, maxBytes })
        const clientUuid = generateClientUuid()
        const cleanFileName = files.length > 1
          ? `photo_${stage.toLowerCase()}_${Date.now()}_${i + 1}.jpg`
          : `photo_${stage.toLowerCase()}_${Date.now()}.jpg`

        setRetryPayload({ file: compressed.blob, filename: cleanFileName, clientUuid })
        setUploadProgress(
          files.length > 1
            ? `Uploading photo ${i + 1} of ${files.length}…`
            : 'Uploading to private storage and recording evidence…',
        )

        const saved = await uploadEvidencePhoto({
          file: compressed.blob,
          filename: cleanFileName,
          category,
          reference: {
            bookingId,
            operationStage: stage,
            sessionId: sessionId || undefined,
            itemId: itemId || undefined,
          },
          userId,
          clientUuid,
        })

        // Refresh after each photo so gate clears immediately on the first photo (W27)
        status.refresh()
        onPhotoUploaded?.(saved)
      }

      setUploadProgress(null)
      setRetryPayload(null)
      setUploadSuccessMessage('Photo uploaded and linked to evidence.')
      scheduleSuccessClear()
      if (fileInputRef.current) fileInputRef.current.value = ''
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setUploadError(msg)
      setUploadProgress(null)
    } finally {
      setIsUploading(false)
    }
  }

  const handleRetry = async () => {
    if (!retryPayload || !bookingId) return
    const userId = user?.id
    if (!userId) {
      setUploadError('You must be signed in to retry evidence upload.')
      return
    }

    setIsUploading(true)
    setUploadError(null)
    setUploadProgress('Trying the upload again…')

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        throw new Error('You are offline. The photo is not saved yet — tap Retry upload when you are back online.')
      }

      const saved = await uploadEvidencePhoto({
        file: retryPayload.file,
        filename: retryPayload.filename,
        category,
        reference: {
          bookingId,
          operationStage: stage,
          sessionId: sessionId || undefined,
          itemId: itemId || undefined,
        },
        userId,
        clientUuid: retryPayload.clientUuid,
      })

      setUploadProgress(null)
      setRetryPayload(null)
      setUploadSuccessMessage('Photo uploaded and linked to evidence.')
      scheduleSuccessClear()
      if (fileInputRef.current) fileInputRef.current.value = ''
      status.refresh()
      onPhotoUploaded?.(saved)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setUploadError(msg)
      setUploadProgress(null)
    } finally {
      setIsUploading(false)
    }
  }

  return (
    <div {...(id ? { id } : {})} style={{ marginTop: '8px' }}>
      <p
        role={status.error || uploadError ? 'alert' : 'status'}
        style={{
          margin: '6px 0',
          fontSize: 'var(--t-meta)',
          color: (status.error || uploadError)
            ? 'var(--danger-text)'
            : uploadSuccessMessage
              ? 'var(--success-text)'
              : 'var(--muted)',
          fontWeight: uploadSuccessMessage ? 600 : undefined,
        }}
      >
        {uploadError ?? status.error ?? uploadProgress ?? uploadSuccessMessage ?? savedText ?? (
          status.evidence
            ? (itemId
              ? `${status.evidence.filesByUnit[itemId] ?? 0} saved photo(s) linked to ${itemLabel ?? 'this unit'}.`
              : `${status.evidence.files} saved booking photo(s).`)
            : 'Verifying saved booking evidence…'
        )}
      </p>

      {isOffline && (
        <div
          role="alert"
          style={{
            padding: '6px 10px',
            marginBottom: '8px',
            borderRadius: 'var(--r-sm, 6px)',
            background: 'var(--warn-soft, rgba(234, 179, 8, 0.1))',
            color: 'var(--warn-text, #a16207)',
            fontSize: 'var(--t-caption, 12px)',
          }}
        >
          Device is offline. Connect to the internet to upload photos.
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <Button
          variant="secondary"
          disabled={isUploading}
          onClick={status.refresh}
          style={{
            minHeight: 'var(--tap, 44px)',
            padding: '0 10px',
            fontSize: 'var(--t-meta)',
          }}
        >
          Refresh saved evidence
        </Button>

        {bookingId && (
          <>
            <input
              id={inputId}
              ref={fileInputRef}
              type="file"
              accept="image/*,.heic,.heif"
              multiple
              capture="environment"
              disabled={isUploading}
              onChange={handleFileChange}
              style={{ display: 'none' }}
              aria-label={`Take or select ${category} evidence photo${itemLabel ? ` for ${itemLabel}` : ''}`}
            />
            <Button
              variant="secondary"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              aria-label={`Take / Upload ${category} Photo${itemLabel ? ` for ${itemLabel}` : ''}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                minHeight: 'var(--tap, 44px)',
                padding: '0 12px',
                fontSize: 'var(--t-meta)',
              }}
            >
              <Icon name="camera" size={15} />
              <span>{isUploading ? (uploadProgress ?? 'Processing…') : 'Take / Upload Photo'}</span>
            </Button>
          </>
        )}

        {retryPayload && !isUploading && (
          <Button
            variant="secondary"
            onClick={handleRetry}
            style={{
              minHeight: 'var(--tap, 44px)',
              padding: '0 12px',
              fontSize: 'var(--t-meta)',
              color: 'var(--danger-text)',
            }}
          >
            Retry upload
          </Button>
        )}
      </div>
    </div>
  )
}
