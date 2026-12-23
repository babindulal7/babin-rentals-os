import { createAction, type ActionContext, type ActionConfig } from '../core';
import { EVENT_TYPES } from '../../events/eventBus';
import { idempotentInsert, generateClientUuid } from '../../lib/dataAccess';
import { supabase } from '../../lib/supabase';
import { getBusinessToday } from '../../lib/bs';

export type CreateMaintenanceJobInput = {
  /** Optional client-side idempotency UUID (Law 8). */
  clientUuid?: string | undefined;
  /** `product_units.id` (UUID). */
  productUnitId?: string | undefined;
  /** Or serial number (e.g. 'SN-001') to resolve to product_unit_id */
  serialNo?: string | undefined;
  /** 'Preventive Service' | 'Repair' | 'Calibration' | 'Routine Inspection' (default: 'Preventive Service') */
  maintenanceType?: string | undefined;
  /** 'Normal' | 'Urgent' | 'Low' (default: 'Normal') */
  priority?: string | undefined;
  /** 'Scheduled' | 'In Progress' (default: 'Scheduled') */
  status?: string | undefined;
  /** Detailed description of required work */
  description: string;
  /** Scheduled date in YYYY-MM-DD (defaults to current_date) */
  scheduledDate?: string | undefined;
  /** Optional vendor or service partner name */
  vendorName?: string | undefined;
  /** Optional linked damage finding ID (D4, T2-06) */
  damageFindingId?: string | undefined;
  /** Estimated or actual cost in rupees (numeric(14,2)) */
  cost?: number | undefined;
  /** User UUID of technician assigned */
  performedBy?: string | undefined;
  /** Custom record number (e.g. 'MNT-2026-0001') */
  recordNo?: string | undefined;
};

export type CreateMaintenanceJobResult = {
  success: boolean;
  id: string;
  recordNo: string;
};

export const createMaintenanceJobConfig: ActionConfig<CreateMaintenanceJobInput, CreateMaintenanceJobResult> = {
  name: 'CREATE_MAINTENANCE_JOB',
  permissions: ['maintenance.create'],
  implemented: true,

  validate: (input) => {
    if (!input.description || !input.description.trim()) {
      throw new Error('Description is required for maintenance job.');
    }
    if (!input.productUnitId && !input.serialNo) {
      throw new Error('Either productUnitId or serialNo is required to identify the equipment unit.');
    }
    if (input.cost !== undefined && input.cost < 0) {
      throw new Error('Cost cannot be negative.');
    }
  },

  execute: async (input, ctx: ActionContext) => {
    let resolvedUnitId = input.productUnitId;
    let serialNumber = input.serialNo;

    if (!resolvedUnitId && input.serialNo) {
      // Refuse rather than rewrite: a stripped value could match a different unit (RC Step 3 review).
      const safeSerial = input.serialNo.trim();
      if (!safeSerial) {
        throw new Error('Serial number or asset tag is empty or invalid.');
      }
      if (/[,()*%"'\\]/.test(safeSerial)) {
        throw new Error('Serial number or asset tag contains characters that are not allowed.');
      }
      const { data: unit, error: unitError } = await supabase
        .from('product_units')
        .select('id, serial_no, asset_tag')
        .or(`serial_no.eq.${safeSerial},asset_tag.eq.${safeSerial}`)
        .maybeSingle();

      if (unitError || !unit) {
        throw new Error(`Could not find equipment unit with serial/code: ${input.serialNo}`);
      }
      resolvedUnitId = unit.id;
      serialNumber = unit.serial_no ?? input.serialNo;
    }

    if (!resolvedUnitId) {
      throw new Error('Equipment unit id could not be resolved.');
    }

    // Generate record_no if not provided
    let recordNo = input.recordNo?.trim();
    if (!recordNo) {
      const { data: minted, error: numberError } = await supabase.rpc('next_document_number', { p_sequence_key: 'maintenance' });
      if (numberError || !minted) {
        throw new Error(`No repair job number could be taken, so nothing was saved: ${numberError?.message ?? 'no number returned'}`);
      }
      recordNo = String(minted);
    }

    const clientUuid = input.clientUuid || generateClientUuid();
    const maintenanceType = input.maintenanceType || 'Preventive Service';
    const priority = input.priority || 'Normal';
    const status = input.status || 'Scheduled';
    const scheduledDate = input.scheduledDate || getBusinessToday().toISOString().slice(0, 10);

    const row = {
      client_uuid: clientUuid,
      record_no: recordNo,
      product_unit_id: resolvedUnitId,
      damage_finding_id: input.damageFindingId || null,
      maintenance_type: maintenanceType,
      priority,
      status,
      description: input.description.trim(),
      scheduled_date: scheduledDate,
      vendor_name: input.vendorName ? input.vendorName.trim() : null,
      cost: input.cost !== undefined ? Number(input.cost) : 0,
      performed_by: input.performedBy || null,
      created_by: ctx.userId,
    };

    // Law 6: return explicit granted columns, avoiding revoked 'cost' echo
    const inserted = await idempotentInsert('maintenance_records', row, {
      returningColumns: 'id, record_no, status, product_unit_id',
    });

    const saved = inserted.data as { id?: string; record_no?: string } | null;
    const insertedId = saved?.id || clientUuid;
    // A retry finds the job already saved: report the number it was saved with, not the one just taken.
    recordNo = saved?.record_no ?? recordNo;

    const events = [
      {
        type: EVENT_TYPES.MAINTENANCE_STARTED,
        payload: {
          id: insertedId,
          recordNo,
          productUnitId: resolvedUnitId,
          serialNo: serialNumber,
          type: maintenanceType,
          priority,
          status,
          timestamp: new Date().toISOString(),
          userId: ctx.userId,
        },
      },
    ];

    return {
      result: {
        success: true,
        id: insertedId,
        recordNo,
      },
      events,
    };
  },
};

export const createMaintenanceJob = createAction<CreateMaintenanceJobInput, CreateMaintenanceJobResult>(createMaintenanceJobConfig);
