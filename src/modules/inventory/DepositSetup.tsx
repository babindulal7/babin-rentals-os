import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { useAuth } from '../../lib/auth'
import { canViewMoneyField, gateContext } from '../../lib/fieldGating'
import { RestrictedState, EmptyState } from '../../components/ui/StateViews'
import { Badge } from '../../components/ui/Badge'
import { PageHeader } from '../../components/ui/Page'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { Button } from '../../components/ui/Button'
import { formatMoney, rupees } from '../../lib/money'
import { supabase } from '../../lib/supabase'
import { bulkUpdateProducts } from '../../actions/inventory/bulkUpdateProducts'
import './inventory.css'

export interface DepositSetupProduct {
  id: string
  name: string
  brand: string
  model: string | null
  asset_code: string | null
  category_name: string
  deposit_fixed: number | null
  deposit_percent: number | null
  replacement_value: number | null
  status: string
}

export interface DepositSetupProps {
  embedded?: boolean
  onDone?: () => void
}

type FilterView = 'all' | 'unset' | 'configured'

export default function DepositSetup({ embedded = false }: DepositSetupProps) {
  const { user } = useAuth()
  const role = user?.role ?? 'Client'
  const gctx = gateContext(role)
  const canEdit = canViewMoneyField(gctx, 'booking')

  const [products, setProducts] = useState<DepositSetupProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [filterView, setFilterView] = useState<FilterView>('all')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [dirtyMap, setDirtyMap] = useState<Record<string, Partial<DepositSetupProduct>>>({})
  const [savingId, setSavingId] = useState<string | null>(null)
  const [isSavingAll, setIsSavingAll] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  // CSV Import Modal state
  const [showImportModal, setShowImportModal] = useState(false)
  const [, setImportFile] = useState<File | null>(null)
  const [dryRunResults, setDryRunResults] = useState<{
    valid: Array<{ id: string; name: string; deposit_fixed: number | null; deposit_percent: number | null; replacement_value: number | null }>
    errors: string[]
  } | null>(null)

  // Fetch products
  const loadProducts = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const { data, error: fetchErr } = await supabase
        .from('products_v')
        .select(`
          id,
          name,
          brand,
          model,
          asset_code,
          deposit_fixed,
          deposit_percent,
          replacement_value,
          status,
          inventory_categories ( name )
        `)
        .eq('status', 'Active')
        .order('name')

      if (fetchErr) throw fetchErr

      const mapped: DepositSetupProduct[] = (data || []).map((row: Record<string, unknown>) => {
        const cat = row.inventory_categories as { name?: string } | null
        return {
          id: String(row.id),
          name: String(row.name),
          brand: String(row.brand || ''),
          model: row.model ? String(row.model) : null,
          asset_code: row.asset_code ? String(row.asset_code) : null,
          category_name: cat?.name || 'Uncategorized',
          deposit_fixed: row.deposit_fixed != null ? Number(row.deposit_fixed) : null,
          deposit_percent: row.deposit_percent != null ? Number(row.deposit_percent) : null,
          replacement_value: row.replacement_value != null ? Number(row.replacement_value) : null,
          status: String(row.status || 'Active'),
        }
      })

      setProducts(mapped)
      setDirtyMap({})
    } catch (err: unknown) {
      console.error('Error loading products for deposit setup:', err)
      setError(err instanceof Error ? err.message : 'Failed to load products.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (canEdit) {
      loadProducts()
    }
  }, [canEdit, loadProducts])

  // Progress metrics
  const { totalCount, configuredCount, unsetCount, percentage } = useMemo(() => {
    const total = products.length
    let configured = 0
    for (const p of products) {
      const current = { ...p, ...(dirtyMap[p.id] || {}) }
      const hasFixed = current.deposit_fixed != null && current.deposit_fixed > 0
      const hasPercent =
        current.deposit_percent != null &&
        current.deposit_percent > 0 &&
        current.replacement_value != null &&
        current.replacement_value > 0
      if (hasFixed || hasPercent) {
        configured++
      }
    }
    const unset = total - configured
    const pct = total > 0 ? Math.round((configured / total) * 100) : 0
    return {
      totalCount: total,
      configuredCount: configured,
      unsetCount: unset,
      percentage: pct,
    }
  }, [products, dirtyMap])

  // Categories list
  const categories = useMemo(() => {
    const set = new Set<string>()
    for (const p of products) {
      if (p.category_name) set.add(p.category_name)
    }
    return Array.from(set).sort()
  }, [products])

  // Filtered products
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const current = { ...p, ...(dirtyMap[p.id] || {}) }
      const isConfigured =
        (current.deposit_fixed != null && current.deposit_fixed > 0) ||
        (current.deposit_percent != null &&
          current.deposit_percent > 0 &&
          current.replacement_value != null &&
          current.replacement_value > 0)

      if (filterView === 'unset' && isConfigured) return false
      if (filterView === 'configured' && !isConfigured) return false

      if (categoryFilter !== 'all' && p.category_name !== categoryFilter) return false

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim()
        const matchName = p.name.toLowerCase().includes(q)
        const matchBrand = p.brand.toLowerCase().includes(q)
        const matchCode = (p.asset_code || '').toLowerCase().includes(q)
        if (!matchName && !matchBrand && !matchCode) return false
      }

      return true
    })
  }, [products, dirtyMap, filterView, categoryFilter, searchTerm])

  const handleFieldChange = (
    productId: string,
    field: 'deposit_fixed' | 'deposit_percent' | 'replacement_value',
    rawVal: string,
  ) => {
    const val = rawVal.trim() === '' ? null : Math.max(0, parseFloat(rawVal) || 0)
    setDirtyMap((prev) => ({
      ...prev,
      [productId]: {
        ...(prev[productId] || {}),
        [field]: val,
      },
    }))
  }

  const saveProduct = async (productId: string) => {
    const changes = dirtyMap[productId]
    if (!changes) return

    setSavingId(productId)
    setStatusMessage(null)
    try {
      if (changes.deposit_fixed !== undefined) {
        await bulkUpdateProducts({
          productIds: [productId],
          field: 'deposit_fixed',
          value: { deposit_fixed: changes.deposit_fixed },
          clientUuid: crypto.randomUUID(),
        })
      }
      if (changes.deposit_percent !== undefined) {
        await bulkUpdateProducts({
          productIds: [productId],
          field: 'deposit_percent',
          value: { deposit_percent: changes.deposit_percent },
          clientUuid: crypto.randomUUID(),
        })
      }
      if (changes.replacement_value !== undefined) {
        await bulkUpdateProducts({
          productIds: [productId],
          field: 'replacement_value',
          value: { replacement_value: changes.replacement_value },
          clientUuid: crypto.randomUUID(),
        })
      }

      // Update state locally
      setProducts((prev) =>
        prev.map((p) => (p.id === productId ? { ...p, ...changes } : p)),
      )
      setDirtyMap((prev) => {
        const copy = { ...prev }
        delete copy[productId]
        return copy
      })
      setStatusMessage('Saved successfully.')
    } catch (err: unknown) {
      console.error('Error saving deposit setup for product:', err)
      setError(err instanceof Error ? err.message : 'Failed to save changes.')
    } finally {
      setSavingId(null)
    }
  }

  const saveAllChanged = async () => {
    const dirtyIds = Object.keys(dirtyMap)
    if (dirtyIds.length === 0) return

    setIsSavingAll(true)
    setStatusMessage(null)
    try {
      for (const id of dirtyIds) {
        await saveProduct(id)
      }
      setStatusMessage(`All ${dirtyIds.length} changed products saved successfully.`)
    } catch (err: unknown) {
      console.error('Error saving all changes:', err)
      setError(err instanceof Error ? err.message : 'Failed to save all changes.')
    } finally {
      setIsSavingAll(false)
    }
  }

  // CSV Export
  const exportCsv = () => {
    const headers = [
      'Asset Code',
      'Product Name',
      'Brand',
      'Category',
      'Deposit Fixed (NPR)',
      'Deposit Percent (%)',
      'Replacement Value (NPR)',
    ]
    const rows = products.map((p) => {
      const current = { ...p, ...(dirtyMap[p.id] || {}) }
      return [
        `"${p.asset_code || ''}"`,
        `"${p.name.replace(/"/g, '""')}"`,
        `"${p.brand.replace(/"/g, '""')}"`,
        `"${p.category_name.replace(/"/g, '""')}"`,
        current.deposit_fixed ?? '',
        current.deposit_percent ?? '',
        current.replacement_value ?? '',
      ].join(',')
    })

    const csvContent = [headers.join(','), ...rows].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', `babin-rentals-deposit-setup-${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // CSV Import Dry Run
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImportFile(file)

    const reader = new FileReader()
    reader.onload = (event) => {
      const text = event.target?.result as string
      if (!text) return

      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0)
      if (lines.length <= 1) {
        setDryRunResults({ valid: [], errors: ['CSV file is empty or contains only headers.'] })
        return
      }

      const headers = lines[0]!.split(',').map((h) => h.trim().replace(/^"|"$/g, '').toLowerCase())
      const codeIdx = headers.findIndex((h) => h.includes('asset') || h.includes('code'))
      const nameIdx = headers.findIndex((h) => h.includes('name') || h.includes('product'))
      const fixedIdx = headers.findIndex((h) => h.includes('fixed') || h.includes('deposit fixed'))
      const pctIdx = headers.findIndex((h) => h.includes('percent') || h.includes('%'))
      const repIdx = headers.findIndex((h) => h.includes('replacement'))

      const validRows: Array<{
        id: string
        name: string
        deposit_fixed: number | null
        deposit_percent: number | null
        replacement_value: number | null
      }> = []
      const errors: string[] = []

      for (let i = 1; i < lines.length; i++) {
        const rowStr = lines[i]!
        const cols = rowStr.split(',').map((c) => c.trim().replace(/^"|"$/g, ''))
        const code = codeIdx >= 0 ? cols[codeIdx] : ''
        const name = nameIdx >= 0 ? cols[nameIdx] : ''

        let match = products.find((p) => p.asset_code && p.asset_code === code)
        if (!match && name) {
          match = products.find((p) => p.name.toLowerCase() === name.toLowerCase())
        }

        if (!match) {
          errors.push(`Row ${i + 1}: Could not find matching product for code "${code}" / name "${name}".`)
          continue
        }

        const fixedStr = fixedIdx >= 0 ? cols[fixedIdx] : ''
        const pctStr = pctIdx >= 0 ? cols[pctIdx] : ''
        const repStr = repIdx >= 0 ? cols[repIdx] : ''

        const fixedVal = fixedStr && !isNaN(parseFloat(fixedStr)) ? parseFloat(fixedStr) : null
        const pctVal = pctStr && !isNaN(parseFloat(pctStr)) ? parseFloat(pctStr) : null
        const repVal = repStr && !isNaN(parseFloat(repStr)) ? parseFloat(repStr) : null

        validRows.push({
          id: match.id,
          name: match.name,
          deposit_fixed: fixedVal,
          deposit_percent: pctVal,
          replacement_value: repVal,
        })
      }

      setDryRunResults({ valid: validRows, errors })
    }
    reader.readAsText(file)
  }

  const applyImport = async () => {
    if (!dryRunResults || dryRunResults.valid.length === 0) return
    setIsSavingAll(true)
    try {
      for (const row of dryRunResults.valid) {
        if (row.deposit_fixed !== undefined) {
          await bulkUpdateProducts({
            productIds: [row.id],
            field: 'deposit_fixed',
            value: { deposit_fixed: row.deposit_fixed },
            clientUuid: crypto.randomUUID(),
          })
        }
        if (row.deposit_percent !== undefined) {
          await bulkUpdateProducts({
            productIds: [row.id],
            field: 'deposit_percent',
            value: { deposit_percent: row.deposit_percent },
            clientUuid: crypto.randomUUID(),
          })
        }
        if (row.replacement_value !== undefined) {
          await bulkUpdateProducts({
            productIds: [row.id],
            field: 'replacement_value',
            value: { replacement_value: row.replacement_value },
            clientUuid: crypto.randomUUID(),
          })
        }
      }

      setShowImportModal(false)
      setImportFile(null)
      setDryRunResults(null)
      await loadProducts()
      setStatusMessage(`Successfully imported deposit rules for ${dryRunResults.valid.length} products.`)
    } catch (err: unknown) {
      console.error('Error applying CSV import:', err)
      setError(err instanceof Error ? err.message : 'Failed to apply import.')
    } finally {
      setIsSavingAll(false)
    }
  }

  // Law 6: Warehouse, Technician, Driver, and Client never see deposit setup
  if (!canEdit) {
    return <RestrictedState reason="Deposit setup is a money role action." />
  }

  const content = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md)' }}>
      {/* Progress Card */}
      <div
        style={{
          background: 'var(--surface-raised, #ffffff)',
          border: '1px solid var(--border-subtle, #e5e7eb)',
          borderRadius: 'var(--radius-lg, 12px)',
          padding: 'var(--sp-lg, 16px)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--sp-sm, 8px)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <span style={{ fontSize: '1rem', fontWeight: 600 }}>Deposit Setup Progress</span>
            <span style={{ marginLeft: 8, color: 'var(--text-muted, #6b7280)', fontSize: '0.875rem' }}>
              Staff fill all products before trial
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <Badge
              tone={percentage === 100 ? 'progress' : percentage > 50 ? 'primary' : 'warning'}
              label={`${configuredCount} / ${totalCount} set (${percentage}%)`}
              variant="pill"
            />
            {Object.keys(dirtyMap).length > 0 && (
              <Button
                variant="primary"
                size="sm"
                onClick={saveAllChanged}
                disabled={isSavingAll}
              >
                {isSavingAll ? 'Saving…' : `Save All Changed (${Object.keys(dirtyMap).length})`}
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={exportCsv}>
              Export CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setShowImportModal(true)}>
              Import CSV
            </Button>
          </div>
        </div>

        {/* Visual Progress Bar */}
        <div
          style={{
            height: 8,
            width: '100%',
            backgroundColor: 'var(--bg-subtle, #f3f4f6)',
            borderRadius: 999,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              height: '100%',
              width: `${percentage}%`,
              backgroundColor: percentage === 100 ? '#10b981' : 'var(--primary, #2563eb)',
              transition: 'width 0.3s ease',
            }}
          />
        </div>
      </div>

      {statusMessage && (
        <div
          style={{
            padding: '8px 12px',
            backgroundColor: '#ecfdf5',
            color: '#065f46',
            borderRadius: 6,
            fontSize: '0.875rem',
          }}
        >
          {statusMessage}
        </div>
      )}

      {error && (
        <div
          style={{
            padding: '8px 12px',
            backgroundColor: '#fef2f2',
            color: '#991b1b',
            borderRadius: 6,
            fontSize: '0.875rem',
          }}
        >
          {error}
        </div>
      )}

      {/* Filter and Search Bar */}
      <div
        style={{
          display: 'flex',
          gap: 'var(--sp-sm, 8px)',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <SegmentedControl
            idPrefix="deposit-setup-filter"
            ariaLabel="Deposit setup filters"
            options={[
              { id: 'all', label: `All (${totalCount})` },
              { id: 'unset', label: `No deposit set (${unsetCount})` },
              { id: 'configured', label: `Configured (${configuredCount})` },
            ]}
            value={filterView}
            onChange={(id) => setFilterView(id as FilterView)}
            size="sm"
          />

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            style={{
              height: 36,
              padding: '0 8px',
              borderRadius: 6,
              border: '1px solid var(--border-subtle, #d1d5db)',
              fontSize: '0.875rem',
            }}
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <input
          type="text"
          placeholder="Search product, brand or code…"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          style={{
            height: 36,
            width: 260,
            maxWidth: '100%',
            padding: '0 12px',
            borderRadius: 6,
            border: '1px solid var(--border-subtle, #d1d5db)',
            fontSize: '0.875rem',
          }}
        />
      </div>

      {/* Products Table */}
      {loading ? (
        <div style={{ padding: 'var(--sp-xl)', textAlign: 'center', color: 'var(--text-muted)' }}>
          Loading products catalogue…
        </div>
      ) : filteredProducts.length === 0 ? (
        <EmptyState
          title="No products match your filter"
          description={
            filterView === 'unset'
              ? 'All active products have a deposit rule configured!'
              : 'Try clearing the search or category filter.'
          }
        />
      ) : (
        <div
          style={{
            background: 'var(--surface-raised, #ffffff)',
            border: '1px solid var(--border-subtle, #e5e7eb)',
            borderRadius: 'var(--radius-lg, 12px)',
            overflowX: 'auto',
          }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-subtle, #e5e7eb)', background: 'var(--bg-subtle, #f9fafb)' }}>
                <th style={{ padding: '12px 16px', fontWeight: 600 }}>Product</th>
                <th style={{ padding: '12px 16px', fontWeight: 600 }}>Category</th>
                <th style={{ padding: '12px 16px', fontWeight: 600, width: 140 }}>Fixed Deposit (NPR)</th>
                <th style={{ padding: '12px 16px', fontWeight: 600, width: 120 }}>Deposit %</th>
                <th style={{ padding: '12px 16px', fontWeight: 600, width: 160 }}>Replacement Value</th>
                <th style={{ padding: '12px 16px', fontWeight: 600 }}>Effective Rule</th>
                <th style={{ padding: '12px 16px', fontWeight: 600, width: 90 }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.map((p) => {
                const isDirty = dirtyMap[p.id] !== undefined
                const current = { ...p, ...(dirtyMap[p.id] || {}) }
                const isFixed = current.deposit_fixed != null && current.deposit_fixed > 0
                const isPercent =
                  current.deposit_percent != null &&
                  current.deposit_percent > 0 &&
                  current.replacement_value != null &&
                  current.replacement_value > 0

                let ruleSummary = 'None'
                if (isFixed) {
                  ruleSummary = `Fixed ${formatMoney(rupees(current.deposit_fixed!))}`
                } else if (isPercent) {
                  const estDeposit = (current.replacement_value! * current.deposit_percent!) / 100
                  ruleSummary = `${current.deposit_percent}% (${formatMoney(rupees(estDeposit))})`
                }

                return (
                  <tr
                    key={p.id}
                    style={{
                      borderBottom: '1px solid var(--border-subtle, #f3f4f6)',
                      background: isDirty ? '#fefce8' : 'transparent',
                    }}
                  >
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ fontWeight: 600 }}>{p.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted, #6b7280)' }}>
                        {p.brand} {p.model ? `· ${p.model}` : ''} {p.asset_code ? `· [${p.asset_code}]` : ''}
                      </div>
                    </td>
                    <td style={{ padding: '12px 16px', color: 'var(--text-muted, #4b5563)' }}>
                      {p.category_name}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <input
                        type="number"
                        min="0"
                        step="100"
                        placeholder="e.g. 5000"
                        value={current.deposit_fixed ?? ''}
                        onChange={(e) => handleFieldChange(p.id, 'deposit_fixed', e.target.value)}
                        style={{
                          width: '100%',
                          height: 36,
                          padding: '0 8px',
                          borderRadius: 6,
                          border: '1px solid var(--border-subtle, #d1d5db)',
                        }}
                      />
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        placeholder="e.g. 20"
                        value={current.deposit_percent ?? ''}
                        onChange={(e) => handleFieldChange(p.id, 'deposit_percent', e.target.value)}
                        style={{
                          width: '100%',
                          height: 36,
                          padding: '0 8px',
                          borderRadius: 6,
                          border: '1px solid var(--border-subtle, #d1d5db)',
                        }}
                      />
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <input
                        type="number"
                        min="0"
                        step="1000"
                        placeholder="e.g. 150000"
                        value={current.replacement_value ?? ''}
                        onChange={(e) => handleFieldChange(p.id, 'replacement_value', e.target.value)}
                        style={{
                          width: '100%',
                          height: 36,
                          padding: '0 8px',
                          borderRadius: 6,
                          border: '1px solid var(--border-subtle, #d1d5db)',
                        }}
                      />
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <Badge
                        tone={isFixed || isPercent ? 'progress' : 'neutral'}
                        label={ruleSummary}
                        variant="pill"
                      />
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      {isDirty && (
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={savingId === p.id}
                          onClick={() => saveProduct(p.id)}
                        >
                          {savingId === p.id ? 'Saving…' : 'Save'}
                        </Button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* CSV Import Dry Run Modal */}
      {showImportModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: 16,
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 12,
              padding: 24,
              maxWidth: 600,
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 600 }}>Import Deposit Rules (CSV)</h2>
              <button
                type="button"
                onClick={() => {
                  setShowImportModal(false)
                  setDryRunResults(null)
                  setImportFile(null)
                }}
                style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            <p style={{ margin: 0, color: 'var(--text-muted, #6b7280)', fontSize: '0.875rem' }}>
              Upload a CSV with columns: <strong>Asset Code</strong>, <strong>Product Name</strong>,{' '}
              <strong>Deposit Fixed (NPR)</strong>, <strong>Deposit Percent (%)</strong>,{' '}
              <strong>Replacement Value (NPR)</strong>. A dry run reports all parsed changes before applying.
            </p>

            <input type="file" accept=".csv" onChange={handleFileChange} />

            {dryRunResults && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div
                  style={{
                    padding: 12,
                    backgroundColor: dryRunResults.valid.length > 0 ? '#ecfdf5' : '#fef2f2',
                    borderRadius: 8,
                    fontSize: '0.875rem',
                  }}
                >
                  <strong>Dry Run Result:</strong> {dryRunResults.valid.length} product(s) ready to update.
                  {dryRunResults.errors.length > 0 && (
                    <div style={{ color: '#b91c1c', marginTop: 4 }}>
                      {dryRunResults.errors.length} warning(s)/error(s) found.
                    </div>
                  )}
                </div>

                {dryRunResults.valid.length > 0 && (
                  <div style={{ maxHeight: 200, overflowY: 'auto', border: '1px solid #e5e7eb', borderRadius: 6 }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem' }}>
                      <thead>
                        <tr style={{ background: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
                          <th style={{ padding: 6 }}>Product</th>
                          <th style={{ padding: 6 }}>Fixed Deposit</th>
                          <th style={{ padding: 6 }}>Percent</th>
                          <th style={{ padding: 6 }}>Replacement</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dryRunResults.valid.slice(0, 20).map((r, i) => (
                          <tr key={i} style={{ borderBottom: '1px solid #f3f4f6' }}>
                            <td style={{ padding: 6 }}>{r.name}</td>
                            <td style={{ padding: 6 }}>{r.deposit_fixed ?? '—'}</td>
                            <td style={{ padding: 6 }}>{r.deposit_percent ? `${r.deposit_percent}%` : '—'}</td>
                            <td style={{ padding: 6 }}>{r.replacement_value ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
              <Button
                variant="secondary"
                onClick={() => {
                  setShowImportModal(false)
                  setDryRunResults(null)
                  setImportFile(null)
                }}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={!dryRunResults || dryRunResults.valid.length === 0 || isSavingAll}
                onClick={applyImport}
              >
                {isSavingAll ? 'Applying…' : `Apply ${dryRunResults?.valid.length ?? 0} Updates`}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )

  if (embedded) {
    return content
  }

  return (
    <div style={{ padding: 'var(--sp-lg, 16px)' }}>
      <PageHeader
        title="Deposit Setup"
        description="Configure per-product deposit rules. Fixed deposit wins; otherwise percent of replacement value."
        status={
          <Badge
            tone={percentage === 100 ? 'progress' : 'primary'}
            label={`${configuredCount} / ${totalCount} set`}
            variant="pill"
          />
        }
      />
      <div style={{ marginTop: 'var(--sp-md, 12px)' }}>{content}</div>
    </div>
  )
}
