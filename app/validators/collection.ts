import vine from '@vinejs/vine'
import { MAX_COLLECTION } from '#services/skins/collection_service'
import { CLASSIC, isClassic } from '#services/skins/skin_catalogue'

/** Between the two ranges: neither League's skins nor League Classic's. */
const skinId = vine.createRule((value, _, field) => {
  const id = Number(value)
  if (id > 999_999 && !isClassic(id)) field.report('Not a skin id.', 'skinId', field)
})

/** `PUT /api/desktop/collection` (docs/desktop-sync.md §13). Dates are checked by the service. */
export const collectionValidator = vine.compile(
  vine.object({
    puuid: vine.string().regex(/^[A-Za-z0-9_-]{20,100}$/),
    skins: vine
      .array(
        vine.object({
          // A League skin, or a League Classic one (60,000,000 + its League twin's id).
          id: vine
            .number()
            .withoutDecimals()
            .min(1000)
            .max(CLASSIC + 999_999)
            .use(skinId()),
          purchasedAt: vine.string().maxLength(40).nullable(),
        })
      )
      .maxLength(MAX_COLLECTION),
    readAt: vine.string().maxLength(40),
  })
)
