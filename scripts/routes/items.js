/**
 * Items API endpoints for the Foundry Local REST API
 */

import { formatSource, hasSpellProperty } from './actors.js';

/**
 * An item's dnd5e activities. Since dnd5e 4 these carry what used to be item
 * fields: attack, damage, activation, target and consumption.
 * @param {object} system
 * @returns {object[]}
 */
function activitiesOf(system) {
  const activities = system.activities;
  return activities && typeof activities[Symbol.iterator] === 'function'
    ? Array.from(activities)
    : [];
}

/**
 * @param {object[]} activities
 * @returns {object[]} Every damage or healing part, in activity order
 */
function damagePartsOf(activities) {
  return activities.flatMap((activity) => [
    ...(activity.damage?.parts ?? []),
    ...(activity.healing ? [activity.healing] : [])
  ]);
}

export class ItemsAPI {
  /**
   * Search for items based on query parameters
   * GET /api/items?query=sword&type=weapon&rarity=rare&limit=20
   */
  searchItems(req, res) {
    try {
      const { query, type, rarity, limit = 50 } = req.query;

      // Collect items from both world items and actor items
      let items = [];

      // Add world items
      items.push(...Array.from(game.items.values()));

      // Add items from all actors
      game.actors.forEach((actor) => {
        actor.items.forEach((item) => {
          items.push({
            ...item,
            // Document#id is a prototype getter, which a spread drops
            id: item.id,
            _ownerId: actor.id,
            _ownerName: actor.name
          });
        });
      });

      // Filter by type if specified
      if (type) {
        items = items.filter((item) => item.type === type);
      }

      // Filter by rarity if specified
      if (rarity) {
        items = items.filter((item) => {
          const itemRarity =
            item.system?.rarity?.toLowerCase() ||
            item.system?.details?.rarity?.toLowerCase() ||
            'common';
          return itemRarity === rarity.toLowerCase();
        });
      }

      // Filter by query if specified (search in name and description)
      if (query) {
        const searchQuery = query.toLowerCase();
        items = items.filter((item) => {
          const name = item.name?.toLowerCase() || '';
          const description = item.system?.description?.value?.toLowerCase() || '';
          return name.includes(searchQuery) || description.includes(searchQuery);
        });
      }

      // Remove duplicates based on name and type
      const uniqueItems = [];
      const seen = new Set();

      items.forEach((item) => {
        const key = `${item.name}-${item.type}`;
        if (!seen.has(key)) {
          seen.add(key);
          uniqueItems.push(item);
        }
      });

      // Limit results
      const limitedItems = uniqueItems.slice(0, parseInt(limit));

      // Format response
      const results = limitedItems.map((item) => this.formatItemSummary(item));

      res.json({
        success: true,
        data: results,
        total: results.length,
        query: { query, type, rarity, limit }
      });
    } catch (error) {
      console.error('Foundry Local REST API | Error searching items:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        message: error.message
      });
    }
  }

  /**
   * Get detailed information about a specific item
   * GET /api/items/:id
   */
  getItem(req, res) {
    try {
      const { id } = req.params;

      // First check world items
      let item = game.items.get(id);
      let owner = null;

      // If not found in world items, search actor items
      if (!item) {
        for (const actor of game.actors.values()) {
          const actorItem = actor.items.get(id);
          if (actorItem) {
            item = actorItem;
            owner = { id: actor.id, name: actor.name };
            break;
          }
        }
      }

      if (!item) {
        return res.status(404).json({
          success: false,
          error: 'Item not found',
          message: `Item with ID ${id} does not exist`
        });
      }

      const itemData = this.formatItemDetail(item, owner);

      res.json({
        success: true,
        data: itemData
      });
    } catch (error) {
      console.error('Foundry Local REST API | Error getting item:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        message: error.message
      });
    }
  }

  /**
   * Format item data for summary view (search results)
   */
  formatItemSummary(item) {
    const system = item.system || {};

    return {
      id: item.id,
      name: item.name,
      type: item.type,
      img: item.img,
      rarity: system.rarity || system.details?.rarity || 'common',
      cost: {
        value: system.price?.value || system.cost || 0,
        denomination: system.price?.denomination || 'gp'
      },
      // dnd5e 3+: weight is {value, units}
      weight: (typeof system.weight === 'object' ? system.weight?.value : system.weight) ?? 0,
      quantity: system.quantity || 1,
      equipped: system.equipped || false,
      identified: system.identified !== false,
      attunement: system.attunement || 0,
      source: formatSource(system.source ?? system.details?.source),
      owner: item._ownerName
        ? {
            id: item._ownerId,
            name: item._ownerName
          }
        : null,
      folder: item.folder?.name || null
    };
  }

  /**
   * Format item data for detailed view
   */
  formatItemDetail(item, owner = null) {
    const system = item.system || {};
    const summary = this.formatItemSummary(item);

    // Override owner if provided
    if (owner) {
      summary.owner = owner;
    }

    return {
      ...summary,
      // Additional detailed information
      description: {
        value: system.description?.value || '',
        chat: system.description?.chat || '',
        unidentified: system.description?.unidentified || ''
      },
      properties: this.formatItemProperties(item),
      damage: this.formatDamage(system),
      armor: this.formatArmor(system),
      weapon: this.formatWeapon(item),
      consumable: this.formatConsumable(item),
      spell: this.formatSpell(system),
      uses: this.formatUses(system),
      recharge: this.formatRecharge(system),
      ...this.formatUsage(system),
      requirements: system.requirements || '',
      flags: item.flags,
      effects: Array.from(item.effects || []).map((effect) => ({
        id: effect.id,
        name: effect.name,
        icon: effect.img,
        disabled: effect.disabled,
        transfer: effect.transfer,
        // v14 moved changes to `system.changes`; v13 has them at the top level.
        changes: effect.system?.changes ?? effect.changes ?? []
      }))
    };
  }

  /**
   * Format item properties based on type
   */
  formatItemProperties(item) {
    const system = item.system || {};
    const properties = {};

    // A Set of property keys since dnd5e 3, an object of booleans before
    const source = system.properties ?? [];
    const keys =
      typeof source[Symbol.iterator] === 'function'
        ? source
        : Object.keys(source).filter((key) => source[key]);
    for (const key of keys) {
      properties[key] = true;
    }

    // Armor properties
    if (this.formatArmor(system)) {
      properties.armor = true;
    }

    // Magic item properties
    if (system.rarity && system.rarity !== 'common') {
      properties.magical = true;
    }

    // Consumable properties
    if (item.type === 'consumable') {
      properties.consumable = true;
    }

    return properties;
  }

  /**
   * Format limited uses. `per` is the first recovery period.
   */
  formatUses(system) {
    const { value, max, spent, per, recovery } = system.uses ?? {};
    return {
      value: value ?? Math.max((Number(max) || 0) - (spent ?? 0), 0),
      max: max || 0,
      // dnd5e 4+: a list of recoveries; before, a formula beside `per`
      per: recovery?.[0]?.period ?? per ?? null,
      recovery: recovery ?? null
    };
  }

  /**
   * Format a "recharge 5-6" style recovery
   */
  formatRecharge(system) {
    const { recovery } = system.uses ?? {};
    if (!Array.isArray(recovery)) {
      // Before dnd5e 4
      const { value, charged } = system.recharge ?? {};
      return { value: value ?? null, charged: charged ?? true };
    }
    const recharge = recovery.find((entry) => entry.period === 'recharge');
    if (!recharge) return { value: null, charged: true };
    return { value: Number(recharge.formula) || 6, charged: !system.uses.spent };
  }

  /**
   * Format how the item is used. Spells carry these fields themselves, other
   * items on their first activity; a weapon's range is on the item.
   */
  formatUsage(system) {
    const [activity = {}] = activitiesOf(system);
    const activation = system.activation ?? activity.activation;
    const duration = system.duration ?? activity.duration;
    const range = system.range ?? activity.range;
    const { template, affects } = system.target ?? activity.target ?? {};
    const area = template?.type ? template : null;

    return {
      activation: {
        type: activation?.type || null,
        cost: activation?.value ?? null,
        condition: activation?.condition || ''
      },
      duration: {
        value: duration?.value || null,
        units: duration?.units || null
      },
      range: {
        value: range?.value || null,
        long: range?.long || null,
        reach: range?.reach || null,
        units: range?.units || null
      },
      target: {
        value: (area ? area.size : affects?.count) || null,
        width: area?.width || null,
        units: area?.units || null,
        type: area?.type || affects?.type || null
      }
    };
  }

  /**
   * Format damage and healing: the item's base damage, then the parts of every
   * activity. A part with a choice of types lists them as `acid/cold`.
   */
  formatDamage(system) {
    const base = system.damage?.base;
    const versatile = system.damage?.versatile?.formula || '';
    const parts = [
      base,
      // A prepared attack activity repeats the base damage, flagged `base`.
      ...damagePartsOf(activitiesOf(system)).filter((part) => !part.base)
    ]
      .filter((part) => part?.formula)
      .map((part) => ({ formula: part.formula, type: Array.from(part.types ?? []).join('/') }));

    if (parts.length === 0 && !versatile) return null;

    return { parts, versatile, base: base?.formula || '' };
  }

  /**
   * Format armor information. Every dnd5e weapon and piece of equipment has
   * an `armor` field; only those with an armor class are armor.
   */
  formatArmor(system) {
    if (typeof system.armor?.value !== 'number') return null;

    return {
      type: system.type?.value || '',
      value: system.armor.value,
      dex: system.armor.dex ?? null,
      magicalBonus: Number(system.armor.magicalBonus) || 0
    };
  }

  /**
   * Format weapon information
   */
  formatWeapon(item) {
    if (item.type !== 'weapon') return null;
    const system = item.system || {};
    const attack = activitiesOf(system).find((activity) => activity.type === 'attack');

    return {
      weaponType: system.type?.value || '',
      actionType: attack?.actionType || '',
      attack: {
        bonus: attack?.attack?.bonus || '',
        flat: attack?.attack?.flat || false
      },
      enchantment: Number(system.magicalBonus) || 0,
      // `proficient: null` means automatic; the multiplier is the resolved value.
      proficient: Boolean(system.proficient ?? system.proficiencyMultiplier)
    };
  }

  /**
   * Format consumable information
   */
  formatConsumable(item) {
    if (item.type !== 'consumable') return null;
    const system = item.system || {};
    const [target] = activitiesOf(system).flatMap(
      (activity) => activity.consumption?.targets ?? []
    );

    return {
      type: system.type?.value || '',
      subtype: system.type?.subtype || '',
      autoDestroy: system.uses?.autoDestroy ?? false,
      consume: target ? { type: target.type, target: target.target, amount: target.value } : null
    };
  }

  /**
   * Format spell information for spell items
   */
  formatSpell(system) {
    if (!system.level && system.level !== 0) return null;

    const scaled = damagePartsOf(activitiesOf(system)).find((part) => part.scaling?.mode);
    const { mode = '', number, formula } = scaled?.scaling ?? {};
    const dice = number && scaled?.denomination ? `${number}d${scaled.denomination}` : '';

    return {
      level: system.level,
      school: system.school || '',
      components: {
        vocal: hasSpellProperty(system, 'vocal'),
        somatic: hasSpellProperty(system, 'somatic'),
        material: hasSpellProperty(system, 'material'),
        ritual: hasSpellProperty(system, 'ritual'),
        concentration: hasSpellProperty(system, 'concentration')
      },
      materials: {
        value: system.materials?.value || '',
        consumed: system.materials?.consumed || false,
        cost: system.materials?.cost || 0,
        supply: system.materials?.supply || 0
      },
      preparation: {
        // dnd5e 5+: `prepared` is 0, 1 or 2 (always prepared) and `method`
        // replaces `preparation.mode`
        mode: system.prepared === 2 ? 'always' : (system.method ?? system.preparation?.mode ?? ''),
        prepared: Boolean(system.prepared ?? system.preparation?.prepared)
      },
      scaling: {
        mode,
        formula: formula || dice
      }
    };
  }
}
