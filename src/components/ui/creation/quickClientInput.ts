/**
 * What the global New Client dialog sends, and when its request key is renewed.
 *
 * OS-BUG-02 (R-1220 trial repair). The dialog used to call `createClient` with
 * no `clientUuid` — `createClient.validate` refuses that, so every save ended in
 * "This client carries no idempotency key… Nothing was sent." — and with field
 * names the action never reads (`typeParent`, `panNumber`, `address`), so the
 * type, PAN and address the operator typed were dropped even once the key was
 * fixed. TypeScript did not catch either: the object was passed as a variable,
 * so no excess-property check ran.
 *
 * Pure on purpose (the page owns no rules): the mapping and the key policy are
 * testable without rendering anything.
 *
 * KEY POLICY (Law 8). One key per logical create intent. The key is minted at
 * the first Save, reused by every retry of the same client, and renewed only
 * when the operator changes WHO the client is (name, phone, e-mail, type) —
 * a real identity edit — or once the database has confirmed the create. It is
 * never the phone: phone uniqueness is a separate server rule, and two real
 * people may share a number.
 */
import type { CreateClientInput } from '../../../actions/clients/createClient'
import type { OrganisationType } from '../../../lib/queries/clients'
import { canonicalPhone } from '../../../lib/phone'
import { sanitizeEmail } from '../../../lib/formForgiveness'
import { sanitizePan } from '../../../lib/pan'

/** The seven `client_organisation_subtype` members — the same list the Clients page offers. */
export const QUICK_ORGANISATION_TYPES: readonly OrganisationType[] = [
  'Production House',
  'Rental House',
  'College / Institution',
  'Corporate / Agency',
  'Government / NGO',
  'Broadcaster',
  'Other',
]

export interface QuickClientForm {
  type: 'Individual' | 'Organisation'
  orgSubtype: OrganisationType
  name: string
  phone: string
  email: string
  pan: string
  address: string
  notes: string
}

/** The strings the database would hold — so a stray space or "98-012…" is not a different client. */
export function quickClientIdentity(form: QuickClientForm): string {
  return [form.type, form.name.trim(), canonicalPhone(form.phone), sanitizeEmail(form.email)].join('|')
}

export interface QuickClientKey {
  key: string
  identity: string
}

/**
 * The key to use for this attempt: the held one while the identity is unchanged,
 * a fresh one otherwise. Returned, not stored — the caller keeps it in a ref.
 */
export function keyForAttempt(held: QuickClientKey | null, form: QuickClientForm, mint: () => string): QuickClientKey {
  const identity = quickClientIdentity(form)
  return held !== null && held.identity === identity ? held : { key: mint(), identity }
}

/** Exactly the fields `createClient` reads, under the names it reads them. */
export function quickClientInput(form: QuickClientForm, clientUuid: string): CreateClientInput {
  const email = sanitizeEmail(form.email)
  const pan = sanitizePan(form.pan)
  const address = form.address.trim()
  const notes = form.notes.trim()
  return {
    name: form.name.trim(),
    phone: canonicalPhone(form.phone),
    clientType: form.type,
    ...(form.type === 'Organisation' ? { orgSubtype: form.orgSubtype } : {}),
    ...(email === '' ? {} : { email }),
    ...(pan === '' ? {} : { panVat: pan }),
    ...(address === '' ? {} : { addressLine: address }),
    ...(notes === '' ? {} : { notes }),
    clientUuid,
  }
}
