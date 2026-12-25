import { supabase } from '../supabase'
import { listWarehouses, type WarehouseOption } from './warehouses'
import { castRows } from './queryTypes'

/** A branch as stored. No staff, stock or revenue figures: no query measures them per branch. */
export interface LiveBranch {
  id: string
  code: string
  name: string
  address: string
  phone: string
  isActive: boolean
  warehouses: WarehouseOption[]
}

interface Row {
  id: string
  branch_code: string | null
  name: string
  address?: string | null
  phone?: string | null
  is_active: boolean
}

/**
 * Contact columns are not readable from the table (0290, R-1212.11): `directory`
 * roles go through the RPC, everyone else gets the granted columns only.
 */
export async function listLiveBranches(directory: boolean): Promise<LiveBranch[]> {
  const read = directory
    ? supabase.rpc('get_branch_directory')
    : supabase.from('branches').select('id, branch_code, name, is_active').order('branch_code', { ascending: true })
  const [{ data, error }, warehouses] = await Promise.all([read, listWarehouses()])
  if (error) throw new Error(`Could not read the branches: ${error.message}`)

  return castRows<Row>(data).map((b) => ({
    id: b.id,
    code: b.branch_code ?? '',
    name: b.name,
    address: b.address ?? '',
    phone: b.phone ?? '',
    isActive: b.is_active,
    warehouses: warehouses.filter((w) => w.branchId === b.id),
  }))
}
