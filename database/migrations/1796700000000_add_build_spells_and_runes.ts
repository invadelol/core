import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A build's summoner spells (D then F) and rune page (eleven ids in the order of a build link's
 * `r=`: primary tree, keystone, rows 1-3, secondary tree, its two runes, shards), null when the
 * build has none. Two nullable columns: additive and safe on a live database, no row changes.
 */
export default class AddBuildSpellsAndRunes extends BaseSchema {
  async up() {
    this.schema.alterTable('invade_build', (t) => {
      t.specificType('spells', 'integer[]')
      t.specificType('runes', 'integer[]')
    })
  }

  async down() {
    this.schema.alterTable('invade_build', (t) => {
      t.dropColumn('runes')
      t.dropColumn('spells')
    })
  }
}
