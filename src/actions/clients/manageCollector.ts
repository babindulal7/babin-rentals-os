import { supabase } from '../../lib/supabase'
import { generateClientUuid } from '../../lib/dataAccess'
import { canManageClientCollectors } from '../../lib/rbac'
import type { ActionContext } from '../core'
import type { ClientIdDocumentType } from '../../types/database'

export interface CreateClientCollectorInput {
  clientId: string
  clientUuid?: string | undefined
  name: string
  phone: string
  roleTitle?: string | null | undefined
  idType?: ClientIdDocumentType | null | undefined
  idNumber?: string | null | undefined
  evidenceFileId: string
}

export interface CreateClientCollectorResult {
  success: true
  collectorId: string
  clientId: string
  name: string
}

export const createClientCollectorConfig = {
  name: 'clients.createClientCollector',
  capability: 'client.manage_id',
  permissions: ['client.manage_id'],
  implemented: true,
}

/**
 * Saves an authorized collector against a client record (Rulings W28, W34 / Task T2-12).
 * Enables one-tap receiver selection at Handover.
 */
export async function createClientCollector(
  input: CreateClientCollectorInput,
  ctx: ActionContext,
): Promise<CreateClientCollectorResult> {
  if (!ctx.userId || !ctx.role) {
    throw new Error('Not recorded — an active authenticated session is required.')
  }
  if (!canManageClientCollectors(ctx.role)) {
    throw new Error(`Role ${ctx.role} is not permitted to manage client collectors.`)
  }
  if (!input.clientId) {
    throw new Error('A client ID is required.')
  }
  if (!input.name || input.name.trim() === '') {
    throw new Error('Collector name is required.')
  }
  if (!input.phone || input.phone.trim() === '') {
    throw new Error('Collector phone is required.')
  }
  if (!input.evidenceFileId) throw new Error('An uploaded collector ID photo is required.')
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Connect to the internet to save a collector.')
  }

  const clientUuid = input.clientUuid ?? generateClientUuid()

  // Verify client exists
  const { data: client, error: cErr } = await supabase
    .from('clients')
    .select('id, name')
    .eq('id', input.clientId)
    .maybeSingle()

  if (cErr || !client) {
    throw new Error(`Client ${input.clientId} not found: ${cErr?.message ?? 'unknown'}`)
  }

  const { data: inserted, error: insErr } = await supabase
    .from('client_collectors')
    .insert({
      client_uuid: clientUuid,
      client_id: input.clientId,
      name: input.name.trim(),
      phone: input.phone.trim(),
      role_title: input.roleTitle?.trim() || null,
      id_type: input.idType ?? null,
      id_number: input.idNumber?.trim() || null,
      evidence_file_id: input.evidenceFileId,
      is_active: true,
      created_by: ctx.userId,
      updated_by: ctx.userId,
    })
    .select('id')
    .single()

  if (insErr || !inserted) {
    throw new Error(`Failed to save client collector: ${insErr?.message ?? 'unknown'}`)
  }

  // 0182 writes a sanitized audit event atomically with the collector row.

  return {
    success: true,
    collectorId: inserted.id,
    clientId: input.clientId,
    name: input.name.trim(),
  }
}

export async function deactivateClientCollector(
  collectorId: string,
  ctx: ActionContext,
): Promise<{ success: true; collectorId: string }> {
  if (!ctx.userId || !ctx.role) {
    throw new Error('Not recorded — an active authenticated session is required.')
  }
  if (!canManageClientCollectors(ctx.role)) {
    throw new Error(`Role ${ctx.role} is not permitted to manage client collectors.`)
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Connect to the internet to deactivate a collector.')
  }
  const { data, error } = await supabase
    .from('client_collectors')
    .update({ is_active: false })
    .eq('id', collectorId)
    .select('id')
    .maybeSingle()

  if (error || !data) {
    throw new Error('Collector was not deactivated. Refresh the client and try again.')
  }


  return { success: true, collectorId }
}
