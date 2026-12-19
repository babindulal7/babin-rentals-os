import { useRef, useState, type HTMLAttributes, type KeyboardEvent, type ReactNode } from 'react'
import { useViewport } from '../../lib/device'
import { isNestedTableControl } from './tableInteraction'
import {
  clampColumnWidth,
  MAX_COL_WIDTH,
  MIN_COL_WIDTH,
  useTablePreferences,
  type TableDensity,
} from './useTablePreferences'

/** Shared scroll and visual contract for established tables that migrate in stages. */
export function DataTableShell({
  ariaLabel,
  tableId,
  userScope = 'staff',
  children,
  className,
  ...props
}: HTMLAttributes<HTMLDivElement> & {
  ariaLabel: string
  tableId?: string
  userScope?: string
}) {
  const device = useViewport()
  const { prefs, setDensity, resetPreferences } = useTablePreferences(tableId, device, userScope)
  const activeDensity: TableDensity = prefs.density ?? 'comfortable'
  const densityClass = tableId ? `data-table-shell--${activeDensity}` : ''

  return (
    <>
      {tableId && (
        <div className="data-table__toolbar" role="toolbar" aria-label={`${ariaLabel} density controls`}>
          <div className="data-table__density-group" role="radiogroup" aria-label="Row density">
            {(['compact', 'standard', 'comfortable'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={activeDensity === mode}
                className={`data-table__tool-btn${activeDensity === mode ? ' is-active' : ''}`}
                onClick={() => setDensity(mode)}
              >
                {mode[0]!.toUpperCase() + mode.slice(1)}
              </button>
            ))}
          </div>
          {prefs.density && (
            <button type="button" className="data-table__tool-btn" onClick={resetPreferences}>
              Reset layout
            </button>
          )}
        </div>
      )}
      <div
        className={['data-table-shell', 'rsp-table-scroll', densityClass, className].filter(Boolean).join(' ')}
        role="region"
        aria-label={ariaLabel}
        tabIndex={0}
        {...props}
      >
        {children}
      </div>
    </>
  )
}

export interface DataTableColumn<Row> {
  /** Stable key for testability and responsive column targeting. */
  id: string
  header: ReactNode
  cell: (row: Row) => ReactNode
  align?: 'left' | 'right'
  width?: string | number
  /** Hide low-priority columns on narrow screens without hiding the identity column. */
  hideOnMobile?: boolean
  /** Mandatory identity or action columns cannot be hidden via column chooser. */
  required?: boolean
  sortable?: boolean
  /** Text used as the compact record's field label. */
  mobileLabel?: string
}

export interface DataTableProps<Row> {
  ariaLabel: string
  /** Stable identifier enabling persisted column widths, visibility, and density. */
  tableId?: string
  /** Non-PII scope key (e.g. role or session hash) isolating preferences on shared devices. */
  userScope?: string
  /** Enable adjustable columns/density/visibility toolbar when tableId is provided (default true). */
  adjustable?: boolean
  columns: readonly DataTableColumn<Row>[]
  rows: readonly Row[]
  getRowId: (row: Row) => string
  selectedIds?: ReadonlySet<string>
  onSelectedIdsChange?: (ids: Set<string>) => void
  onRowOpen?: (row: Row) => void
  rowActions?: (row: Row) => ReactNode
  emptyState?: ReactNode
  loading?: boolean
  error?: ReactNode
  density?: TableDensity
  visibleColumnIds?: readonly string[]
  sort?: { columnId: string; direction: 'asc' | 'desc' }
  onSortChange?: (sort: { columnId: string; direction: 'asc' | 'desc' }) => void
  /** Keeps a compact mobile alternative opt-in instead of shrinking a desktop table. */
  mobileRow?: (row: Row) => ReactNode
}

/**
 * Shared, presentation-only operational table.
 *
 * It owns selection, keyboard row opening, sticky semantic headers, bounded
 * pointer/keyboard column resizing, column visibility, density, and predictable
 * empty/loading states. Sorting, filtering, pagination and record mutations stay
 * with the page that owns the data.
 */
export function DataTable<Row>({
  ariaLabel,
  tableId,
  userScope = 'staff',
  adjustable = Boolean(tableId),
  columns,
  rows,
  getRowId,
  selectedIds = new Set<string>(),
  onSelectedIdsChange,
  onRowOpen,
  rowActions,
  emptyState,
  loading = false,
  mobileRow,
  error,
  density = 'comfortable',
  visibleColumnIds,
  sort,
  onSortChange,
}: DataTableProps<Row>) {
  const device = useViewport()
  const phone = device === 'phone'
  const { prefs, setColumnWidth, toggleColumnVisibility, setDensity, resetPreferences } =
    useTablePreferences(adjustable ? tableId : undefined, device, userScope)
  const [columnsOpen, setColumnsOpen] = useState(false)
  const thRefs = useRef<Record<string, HTMLTableCellElement | null>>({})

  const activeDensity: TableDensity = (adjustable && prefs.density) || density
  const mandatoryId = columns[0]?.id
  const isRequiredCol = (col: DataTableColumn<Row>) => Boolean(col.required || col.id === mandatoryId)

  const baseColumns = visibleColumnIds
    ? columns.filter((column) => visibleColumnIds.includes(column.id))
    : columns
  const visibleColumns = adjustable
    ? baseColumns.filter((column) => isRequiredCol(column) || !prefs.hiddenIds.includes(column.id))
    : baseColumns

  const selectable = Boolean(onSelectedIdsChange)
  const allSelected = rows.length > 0 && rows.every((row) => selectedIds.has(getRowId(row)))
  const hasCustomLayout =
    Object.keys(prefs.widths).length > 0 || prefs.hiddenIds.length > 0 || Boolean(prefs.density)

  const setRowSelected = (id: string, selected: boolean) => {
    if (!onSelectedIdsChange) return
    const next = new Set(selectedIds)
    if (selected) next.add(id)
    else next.delete(id)
    onSelectedIdsChange(next)
  }

  const toggleAll = (selected: boolean) => {
    if (!onSelectedIdsChange) return
    const next = new Set(selectedIds)
    rows.forEach((row) => {
      const id = getRowId(row)
      if (selected) next.add(id)
      else next.delete(id)
    })
    onSelectedIdsChange(next)
  }

  const openFromKeyboard = (event: KeyboardEvent<HTMLTableRowElement>, row: Row) => {
    if (!onRowOpen || event.target !== event.currentTarget) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onRowOpen(row)
    }
  }

  const startPointerResize = (columnId: string, startX: number) => {
    const th = thRefs.current[columnId]
    const initialWidth =
      prefs.widths[columnId] ??
      (th ? th.getBoundingClientRect().width : 160)
    const onMove = (ev: PointerEvent) => {
      setColumnWidth(columnId, initialWidth + (ev.clientX - startX))
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const handleResizeKey = (columnId: string, event: KeyboardEvent<HTMLDivElement>) => {
    const th = thRefs.current[columnId]
    const current = prefs.widths[columnId] ?? (th ? th.getBoundingClientRect().width : 160)
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      setColumnWidth(columnId, current + 16)
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      setColumnWidth(columnId, current - 16)
    } else if (event.key === 'Home') {
      event.preventDefault()
      setColumnWidth(columnId, MIN_COL_WIDTH)
    } else if (event.key === 'End') {
      event.preventDefault()
      setColumnWidth(columnId, MAX_COL_WIDTH)
    }
  }

  const autoFitColumn = (columnId: string) => {
    const th = thRefs.current[columnId]
    const table = th?.closest('table')
    if (!th || !table) {
      setColumnWidth(columnId, 180)
      return
    }
    const colIndex = Array.from(th.parentElement?.children ?? []).indexOf(th)
    let maxW = th.scrollWidth + 24
    if (colIndex >= 0) {
      table.querySelectorAll('tbody tr').forEach((tr) => {
        const cell = tr.children[colIndex] as HTMLElement | undefined
        if (cell) maxW = Math.max(maxW, cell.scrollWidth + 20)
      })
    }
    setColumnWidth(columnId, clampColumnWidth(maxW))
  }

  if (error) return <div className="data-table__empty" role="alert">{error}</div>

  if (phone) return (
    <section className="data-table__records" aria-label={ariaLabel} aria-busy={loading}>
      {loading ? <div className="data-table__empty" role="status">Loading records…</div> : rows.length === 0
        ? <div className="data-table__empty" role="status">{emptyState ?? 'No records found.'}</div>
        : rows.map((row) => {
          const id = getRowId(row)
          return <article className="data-table__record" key={id}>
            {selectable && <label className="data-table__record-select"><input type="checkbox" checked={selectedIds.has(id)} onChange={(event) => setRowSelected(id, event.currentTarget.checked)} />Select {id}</label>}
            {mobileRow ? mobileRow(row) : <dl>{visibleColumns.filter((column) => !column.hideOnMobile).map((column) => <div key={column.id}><dt>{column.mobileLabel ?? column.header}</dt><dd>{column.cell(row)}</dd></div>)}</dl>}
            {(onRowOpen || rowActions) && <div className="data-table__record-actions">
              {onRowOpen && <button type="button" className="data-table__sort" onClick={() => onRowOpen(row)}>Open {id}</button>}
              {rowActions?.(row)}
            </div>}
          </article>
        })}
    </section>
  )

  return (
    <>
      {adjustable && (
        <div className="data-table__toolbar" role="toolbar" aria-label={`${ariaLabel} layout controls`}>
          <div className="data-table__density-group" role="radiogroup" aria-label="Row density">
            {(['compact', 'standard', 'comfortable'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={activeDensity === mode}
                className={`data-table__tool-btn${activeDensity === mode ? ' is-active' : ''}`}
                onClick={() => setDensity(mode)}
              >
                {mode[0]!.toUpperCase() + mode.slice(1)}
              </button>
            ))}
          </div>
          <div className="data-table__toolbar-actions">
            <button
              type="button"
              className="data-table__tool-btn"
              aria-expanded={columnsOpen}
              onClick={() => setColumnsOpen((o) => !o)}
            >
              Columns
            </button>
            {hasCustomLayout && (
              <button
                type="button"
                className="data-table__tool-btn"
                onClick={resetPreferences}
              >
                Reset layout
              </button>
            )}
          </div>
          {columnsOpen && (
            <div className="data-table__columns-menu" role="group" aria-label="Toggle columns">
              {baseColumns.map((column) => {
                const required = isRequiredCol(column)
                const checked = required || !prefs.hiddenIds.includes(column.id)
                return (
                  <label key={column.id} className="data-table__column-option">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={required}
                      onChange={() => !required && toggleColumnVisibility(column.id)}
                    />
                    <span>{typeof column.header === 'string' ? column.header : column.mobileLabel ?? column.id}</span>
                  </label>
                )
              })}
            </div>
          )}
        </div>
      )}
      <DataTableShell ariaLabel={ariaLabel} aria-busy={loading}>
        <table className={`data-table data-table--${activeDensity}`}>
          <caption className="sr-only">{ariaLabel}</caption>
          <thead className="data-table__head">
            <tr>
              {selectable && (
                <th scope="col" style={{ width: 60 }}>
                  <label className="data-table-selection-hit">
                  <input
                    type="checkbox"
                    aria-label={allSelected ? 'Deselect all rows' : 'Select all rows'}
                    checked={allSelected}
                    ref={(input) => { if (input) input.indeterminate = !allSelected && rows.some((row) => selectedIds.has(getRowId(row))) }}
                    onChange={(event) => toggleAll(event.currentTarget.checked)}
                  />
                  </label>
                </th>
              )}
              {visibleColumns.map((column) => {
                const resolvedWidth = (adjustable ? prefs.widths[column.id] : undefined) ?? column.width
                const numericWidth = typeof resolvedWidth === 'number' ? resolvedWidth : 160
                return (
                  <th
                    key={column.id}
                    ref={(el) => { thRefs.current[column.id] = el }}
                    scope="col"
                    aria-sort={column.sortable && onSortChange ? (sort?.columnId === column.id ? sort.direction === 'asc' ? 'ascending' : 'descending' : 'none') : undefined}
                    className={column.hideOnMobile ? 'rsp-hide-phone' : undefined}
                    style={{ width: resolvedWidth, textAlign: column.align ?? 'left', position: 'relative' }}
                  >
                    {column.sortable && onSortChange ? <button type="button" className="data-table__sort" onClick={() => onSortChange({ columnId: column.id, direction: sort?.columnId === column.id && sort.direction === 'asc' ? 'desc' : 'asc' })}>{column.header}<span aria-hidden="true">{sort?.columnId === column.id ? sort.direction === 'asc' ? '↑' : '↓' : '↕'}</span></button> : <span>{column.header}</span>}
                    {adjustable && (
                      <div
                        role="separator"
                        aria-orientation="vertical"
                        aria-label={`Resize ${typeof column.header === 'string' ? column.header : column.id} column`}
                        aria-valuemin={MIN_COL_WIDTH}
                        aria-valuemax={MAX_COL_WIDTH}
                        aria-valuenow={Math.round(numericWidth)}
                        tabIndex={0}
                        className="data-table__resize-handle"
                        onPointerDown={(e) => {
                          e.preventDefault()
                          startPointerResize(column.id, e.clientX)
                        }}
                        onDoubleClick={() => autoFitColumn(column.id)}
                        onKeyDown={(e) => handleResizeKey(column.id, e)}
                      />
                    )}
                  </th>
                )
              })}
              {rowActions && <th scope="col" aria-label="Actions" style={{ width: 52 }} />}
            </tr>
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: 5 }, (_, index) => (
                  <tr className="data-table__row" key={`loading-${index}`} aria-hidden="true">
                    {Array.from({ length: visibleColumns.length + (selectable ? 1 : 0) + (rowActions ? 1 : 0) }, (_, cell) => (
                      <td className="data-table__skeleton" key={cell}>&nbsp;</td>
                    ))}
                  </tr>
                ))
              : rows.map((row) => {
                  const id = getRowId(row)
                  const interactive = Boolean(onRowOpen)
                  return (
                    <tr
                      key={id}
                      className={`data-table__row${interactive ? ' data-table__row--interactive' : ''}`}
                      aria-selected={selectable ? selectedIds.has(id) : undefined}
                      tabIndex={interactive ? 0 : undefined}
                      onClick={onRowOpen ? (event) => { if (!event.defaultPrevented && !isNestedTableControl(event.target, event.currentTarget)) onRowOpen(row) } : undefined}
                      onKeyDown={(event) => openFromKeyboard(event, row)}
                    >
                      {selectable && (
                        <td onClick={(event) => event.stopPropagation()}>
                          <label className="data-table-selection-hit">
                          <input
                            type="checkbox"
                            aria-label={`Select row ${id}`}
                            checked={selectedIds.has(id)}
                            onChange={(event) => setRowSelected(id, event.currentTarget.checked)}
                          />
                          </label>
                        </td>
                      )}
                      {visibleColumns.map((column) => (
                        <td
                          key={column.id}
                          className={column.hideOnMobile ? 'rsp-hide-phone' : undefined}
                          style={{ textAlign: column.align ?? 'left' }}
                        >
                          {column.cell(row)}
                        </td>
                      ))}
                      {rowActions && <td onClick={(event) => event.stopPropagation()}>{rowActions(row)}</td>}
                    </tr>
                  )
                })}
          </tbody>
        </table>
        {!loading && rows.length === 0 && (
          <div className="data-table__empty" role="status">{emptyState ?? 'No records found.'}</div>
        )}
      </DataTableShell>
    </>
  )
}
