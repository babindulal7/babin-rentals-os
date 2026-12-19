import { useEffect, useMemo, useState } from 'react'
import { fetchProductPricingTerms, type ProductPricingTerms } from '../../../lib/queries/productPricingTerms'
import { quotableProductId } from '../../../lib/bookingLineQuote'
import type { Line } from './RentalLineItemsTree'

const EMPTY: ReadonlyMap<string, ProductPricingTerms> = new Map()

/**
 * Loads the pricing structures and rulesets of the products on the booking, so
 * the New Rental total runs the same quote the submit sends (bug-review #5).
 * Keyed on product ids only. Money-blind sessions read nothing (RLS returns no
 * terms to them, and the submit does not quote for them either); any failure
 * falls back to the flat rate, exactly as the submit does.
 */
export function useNewRentalPricingTerms(
  lines: readonly Line[],
  canViewMoney: boolean,
): ReadonlyMap<string, ProductPricingTerms> {
  const key = useMemo(
    () =>
      canViewMoney
        ? [...new Set(lines.map((l) => quotableProductId(l)).filter((id): id is string => id !== null))].sort().join(',')
        : '',
    [lines, canViewMoney],
  )
  const [terms, setTerms] = useState<ReadonlyMap<string, ProductPricingTerms>>(EMPTY)

  useEffect(() => {
    if (key === '') {
      setTerms(EMPTY)
      return
    }
    let active = true
    void fetchProductPricingTerms(key.split(','))
      .then((next) => {
        if (active) setTerms(next)
      })
      .catch(() => {
        if (active) setTerms(EMPTY)
      })
    return () => {
      active = false
    }
  }, [key])

  return terms
}
