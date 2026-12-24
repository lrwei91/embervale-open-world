/**
 * Linked 5-part quest chain, rewards, and objective waypoint tracking for Embervale.
 */

export const QUEST_CHAIN = [
  {
    id: 'meet_elder',
    title: "Elder's Welcome",
    description: 'Speak with Elder Rowan in Hearthbrook Village square.',
    targetX: 990,
    targetY: 1530,
    targetLabel: 'Elder Rowan',
    rewardText: '+15 Coins',
    rewardCoins: 15,
    rewardMaxHp: 0,
  },
  {
    id: 'gather_shards',
    title: 'Embers in the Wild',
    description: 'Gather 3 glowing Ember Shards across the valley.',
    targetX: 680,
    targetY: 2210,
    targetLabel: 'Nearest Ember Shard',
    requiredCount: 3,
    rewardText: '+25 Coins, +1 Max Heart',
    rewardCoins: 25,
    rewardMaxHp: 1,
  },
  {
    id: 'light_lighthouse',
    title: 'Beacon of Saltwind',
    description: 'Journey to Emberwatch Lighthouse and relight its beacon.',
    targetX: 3685,
    targetY: 2475,
    targetLabel: 'Emberwatch Lighthouse',
    rewardText: '+30 Coins',
    rewardCoins: 30,
    rewardMaxHp: 0,
  },
  {
    id: 'shrine_voyage',
    title: 'Voyage to Shrine Isle',
    description: 'Sail a boat to Shrine Isle in Mirrormere Lake and commune at the Forest Shrine.',
    targetX: 2060,
    targetY: 1090,
    targetLabel: 'Forest Shrine',
    rewardText: '+40 Coins, +1 Max Heart',
    rewardCoins: 40,
    rewardMaxHp: 1,
  },
  {
    id: 'observatory_bell',
    title: 'Bell of Frostcrown',
    description: 'Climb Cragstone Highlands to Frostcrown Observatory and ring the summit bell.',
    targetX: 3560,
    targetY: 505,
    targetLabel: 'Observatory Bell',
    rewardText: '+50 Coins & Crown of Embervale',
    rewardCoins: 50,
    rewardMaxHp: 0,
  },
];

/**
 * Create mutable quest tracker state.
 */
export function createQuestState() {
  return {
    stepIndex: 0,
    completed: false,
    shardsForQuest: 0,
    lighthouseLit: false,
    shrineBlessed: false,
    bellRung: false,
    winScreenShown: false,
    justCompletedBanner: null,
  };
}

/**
 * Return the currently active quest object, or null if all quests are done.
 * @param {ReturnType<typeof createQuestState>} q
 */
export function getActiveQuest(q) {
  if (q.completed || q.stepIndex >= QUEST_CHAIN.length) return null;
  return QUEST_CHAIN[q.stepIndex];
}

/**
 * Advance to the next quest, applying rewards to the player.
 * @param {object} state
 * @returns {object|null} completed quest
 */
export function completeCurrentQuest(state) {
  const q = state.quests;
  const current = getActiveQuest(q);
  if (!current) return null;

  state.player.coins += current.rewardCoins;
  if (current.rewardMaxHp > 0) {
    state.player.maxHp += current.rewardMaxHp;
    state.player.hp = state.player.maxHp;
  } else {
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + 1);
  }

  q.justCompletedBanner = {
    title: `Quest Complete: ${current.title}`,
    reward: current.rewardText,
    timer: 3.6,
  };

  q.stepIndex += 1;
  if (q.stepIndex >= QUEST_CHAIN.length) {
    q.completed = true;
    q.winScreenShown = true;
    state.mode = 'win';
  }
  state.audio.playQuestComplete();
  return current;
}

/**
 * Resolve dynamic target position (x, y) for the active quest (e.g. nearest shard).
 * @param {object} state
 * @returns {{ x: number, y: number, label: string } | null}
 */
export function getQuestTarget(state) {
  const current = getActiveQuest(state.quests);
  if (!current) return null;

  if (current.id === 'gather_shards') {
    let best = null;
    let bestDist = Infinity;
    for (const item of state.collectibles) {
      if (item.collected || item.kind !== 'shard') continue;
      const d = Math.hypot(item.x - state.player.x, item.y - state.player.y);
      if (d < bestDist) {
        bestDist = d;
        best = item;
      }
    }
    if (best) {
      return { x: best.x, y: best.y, label: 'Ember Shard' };
    }
  }
  return { x: current.targetX, y: current.targetY, label: current.targetLabel };
}
