import { describe, expect, it } from 'vitest';
import {
  addNotice,
  applyChunk,
  applyOver,
  battleOutcome,
  buildMoveChoice,
  buildSwitchChoice,
  buildTeamChoice,
  DEFAULT_TIMER_STATE,
  formatBattleTime,
  initialBattleState,
  notice,
  opponentOf,
  parseBattleFx,
  resetBattleState,
  resetForRematch,
  type BattleRequest,
  type BattleState,
} from '../src/battle/protocol';
import { TEAM_STURDY } from './battle-harness';

function chunk(...lines: string[]) {
  return lines.join('\n');
}

function previewRequest(): BattleRequest {
  return {
    teamPreview: true,
    side: {
      id: 'p1',
      name: 'Ash',
      pokemon: [
        {
          ident: 'p1: Pikachu',
          details: 'Pikachu, L50, M, shiny',
          condition: '150/212 par',
          active: true,
          item: 'lightball',
          ability: 'static',
          teraType: 'Electric',
          moves: ['thunderbolt', 'voltswitch', 'surf', 'grassknot'],
        },
        {
          ident: 'p1: Garchomp',
          details: 'Garchomp, M',
          condition: '357/357',
          active: false,
          item: 'choicescarf',
          ability: 'roughskin',
          teraType: 'Ground',
          terastallized: 'Ground',
          moves: ['earthquake', 'outrage'],
        },
      ],
    },
  };
}

describe('choice builders', () => {
  it('builds Showdown team preview orders from zero-based lead indexes', () => {
    expect(buildTeamChoice(0, 1)).toBe('team 1');
    expect(buildTeamChoice(0, 3)).toBe('team 123');
    expect(buildTeamChoice(1, 3)).toBe('team 213');
    expect(buildTeamChoice(2, 6)).toBe('team 312456');
    expect(buildTeamChoice(5, 6)).toBe('team 612345');
  });

  it('builds move, Tera and switch choices', () => {
    expect(buildMoveChoice(0, false)).toBe('move 1');
    expect(buildMoveChoice(2, true)).toBe('move 3 terastallize');
    expect(buildMoveChoice(3)).toBe('move 4');
    expect(buildSwitchChoice(0)).toBe('switch 1');
    expect(buildSwitchChoice(5)).toBe('switch 6');
  });
});

describe('initial state and rematch reset', () => {
  it('creates an empty ongoing battle state', () => {
    const st = initialBattleState();
    expect(st).toMatchObject({
      mySide: null,
      playerNames: {},
      request: null,
      requestNonce: 0,
      log: [],
      logSeq: 0,
      turn: 0,
      finished: false,
      finishedReason: null,
      winnerSeat: null,
      forfeitedBy: null,
      error: null,
      battleId: 0,
    });
    expect(st.sides.p1).toEqual({ id: 'p1', name: '', mons: [] });
    expect(st.sides.p2).toEqual({ id: 'p2', name: '', mons: [] });
    expect(opponentOf('p1')).toBe('p2');
    expect(opponentOf('p2')).toBe('p1');
  });

  it('resetForRematch and resetBattleState keep the side, bump battleId and clear everything', () => {
    const dirty: BattleState = {
      ...initialBattleState('p2', 4),
      request: previewRequest(),
      requestNonce: 9,
      log: [{ id: 1, kind: 'win', text: 'old' }],
      logSeq: 1,
      turn: 12,
      finished: true,
      finishedReason: 'battle',
      winnerSeat: 'p1',
      forfeitedBy: 'p2',
      error: 'old error',
      playerNames: { p1: 'Ash', p2: 'Gary' },
    };
    const next = resetForRematch(dirty);
    expect(next.mySide).toBe('p2');
    expect(next.battleId).toBe(5);
    expect(next.request).toBeNull();
    expect(next.log).toEqual([]);
    expect(next.finished).toBe(false);
    expect(next.winnerSeat).toBeNull();
    expect(next.forfeitedBy).toBeNull();
    expect(next.error).toBeNull();
    expect(resetBattleState(next).battleId).toBe(6);
  });
});

describe('player, roster and request handling', () => {
  it('syncs the requesting side, keeps opponent poke placeholders, and parses details/moves', () => {
    const base = initialBattleState();
    const req = previewRequest();
    const st = applyChunk(
      base,
      chunk(
        '|player|p1|Ash|1000|',
        '|player|p2|Gary|1000|',
        '|poke|p1|Pikachu, M|',
        '|poke|p1|Garchomp, M|',
        '|poke|p2|Charizard, F|',
        '|poke|p2|Venusaur, F|',
        `|request|${JSON.stringify(req)}`,
      ),
    );

    expect(st.mySide).toBe('p1');
    expect(st.playerNames).toEqual({ p1: 'Ash', p2: 'Gary' });
    expect(st.sides.p1.name).toBe('Ash');
    expect(st.sides.p2.name).toBe('Gary');
    expect(st.request).toEqual(req);
    expect(st.requestNonce).toBe(1);

    // Request replaces p1's placeholders with real roster data.
    expect(st.sides.p1.mons).toHaveLength(2);
    expect(st.sides.p1.mons.every((m) => !m.placeholder && m.hpKnown)).toBe(true);
    expect(st.sides.p1.mons[0]).toMatchObject({
      name: 'Pikachu',
      species: 'Pikachu',
      level: 50,
      gender: 'M',
      shiny: true,
      hp: 150,
      maxhp: 212,
      status: 'par',
      fainted: false,
      active: true,
      item: 'Light Ball',
      ability: 'static',
      teraType: 'Electric',
      moves: ['Thunderbolt', 'Volt Switch', 'Surf', 'Grass Knot'],
    });
    expect(st.sides.p1.mons[1]).toMatchObject({
      name: 'Garchomp',
      species: 'Garchomp',
      level: 100,
      hp: 357,
      maxhp: 357,
      item: 'Choice Scarf',
      teraType: 'Ground',
      terastallized: 'Ground',
      active: false,
      moves: ['Earthquake', 'Outrage'],
    });

    // Opponent roster is still hidden placeholders from |poke|.
    expect(st.sides.p2.mons).toHaveLength(2);
    expect(st.sides.p2.mons[0]).toMatchObject({
      name: 'Charizard',
      species: 'Charizard',
      gender: 'F',
      placeholder: true,
      hpKnown: false,
      fainted: false,
      active: false,
    });
    expect(st.sides.p2.mons[1].species).toBe('Venusaur');
  });

  it('uses request.side.id to identify the local side and handles wait requests', () => {
    const req: BattleRequest = {
      teamPreview: true,
      side: {
        id: 'p2',
        name: 'Gary',
        pokemon: [{ ident: 'p2: Charizard', details: 'Charizard, F', condition: '298/298', active: true, moves: [] }],
      },
    };
    let st = applyChunk(initialBattleState('p1'), `|request|${JSON.stringify(req)}`);
    expect(st.mySide).toBe('p2');
    expect(st.sides.p2.mons[0]).toMatchObject({ name: 'Charizard', hp: 298, maxhp: 298, active: true });
    expect(st.requestNonce).toBe(1);

    st = applyChunk(st, '|request|{"wait":true}');
    expect(st.request).toBeNull();
    expect(st.requestNonce).toBe(2);
  });

  it('parses fainted conditions, unknown items, missing moves and details tera markers', () => {
    const req: BattleRequest = {
      side: {
        id: 'p1',
        name: 'Ash',
        pokemon: [
          { ident: 'p1: Dead', details: 'Magikarp, L1', condition: '0 fnt', active: false },
          { ident: 'p1: Odd', details: 'Ceruledge, M, tera:Fire', condition: '120/150', active: true, item: 'notarealitem' },
        ],
      },
      active: [{ moves: [{ move: 'Bitter Blade', id: 'bitterblade', pp: 10, maxpp: 10 }] }],
    };
    const st = applyChunk(initialBattleState(), `|request|${JSON.stringify(req)}`);
    expect(st.request?.active?.[0].moves).toHaveLength(1);
    const dead = st.sides.p1.mons[0];
    expect(dead).toMatchObject({ name: 'Dead', species: 'Magikarp', level: 1, hp: 0, maxhp: 0, fainted: true });
    expect(dead.status).toBe('');
    const odd = st.sides.p1.mons[1];
    expect(odd).toMatchObject({
      name: 'Odd',
      species: 'Ceruledge',
      gender: 'M',
      hp: 120,
      maxhp: 150,
      fainted: false,
      active: true,
      item: 'notarealitem',
      terastallized: 'Fire',
    });
  });

  it('surfaces engine errors, bumps the request nonce, and clears errors on the next request', () => {
    const req = previewRequest();
    let st = applyChunk(initialBattleState(), `|request|${JSON.stringify(req)}`);
    expect(st.requestNonce).toBe(1);

    st = applyChunk(st, '|error|[Invalid choice] Can\'t move: You need a teampreview response');
    expect(st.error).toBe("Can't move: You need a teampreview response");
    expect(st.request).toEqual(req);
    expect(st.requestNonce).toBe(2);

    st = applyChunk(st, '|error|');
    expect(st.error).toBe('Invalid choice.');
    expect(st.requestNonce).toBe(3);

    st = applyChunk(st, '|error|Some other error');
    expect(st.error).toBe('Some other error');
    expect(st.requestNonce).toBe(4);

    st = applyChunk(st, '|request|{"wait":true}');
    expect(st.error).toBeNull();
    expect(st.request).toBeNull();
    expect(st.requestNonce).toBe(5);
    // malformed request JSON is ignored
    const same = applyChunk(st, '|request|{not json');
    expect(same.requestNonce).toBe(5);
    expect(same.request).toBeNull();
  });

  it('ignores malformed player lines and handles player name updates', () => {
    const st = applyChunk(initialBattleState(), chunk('|player|p1|New Name|', '|player|p2|', '|player|p3|Bot|'));
    expect(st.playerNames.p1).toBe('New Name');
    expect(st.playerNames.p2).toBe('');
    expect(st.sides.p1.name).toBe('New Name');
    expect((st.playerNames as Record<string, string | undefined>).p3).toBeUndefined();
  });
});

describe('switch, drag, replace and log descriptions', () => {
  function started() {
    return applyChunk(
      initialBattleState('p1'),
      chunk(
        '|player|p1|Ash|',
        '|player|p2|Gary|',
        '|poke|p1|Pikachu, M|',
        '|poke|p1|Garchomp, M|',
        '|poke|p2|Charizard, F|',
        '|poke|p2|Venusaur, F|',
      ),
    );
  }

  it('replaces opponent placeholders on first switch and logs sent-out lines', () => {
    let st = started();
    st = applyChunk(
      st,
      chunk(
        '|switch|p1a: Pikachu|Pikachu, M|212/212',
        '|switch|p2a: Charizard|Charizard, F|298/298',
      ),
    );
    expect(st.sides.p1.mons[0]).toMatchObject({ name: 'Pikachu', active: true, placeholder: false, hp: 212, maxhp: 212 });
    expect(st.sides.p2.mons[0]).toMatchObject({ name: 'Charizard', active: true, placeholder: false, hp: 298, maxhp: 298 });
    expect(st.sides.p2.mons[1]).toMatchObject({ species: 'Venusaur', placeholder: true, active: false });
    expect(st.log.map((l) => l.text)).toEqual([
      'You: Pikachu was sent out!',
      'Foe: Charizard was sent out!',
    ]);
  });

  it('switches actives, finds revealed mons by nickname, and logs drag/replace', () => {
    let st = started();
    st = applyChunk(
      st,
      chunk(
        '|switch|p1a: Pikachu|Pikachu, M|212/212',
        '|switch|p2a: Charizard|Charizard, F|298/298',
        '|switch|p2a: Venusaur|Venusaur, F|364/364',
      ),
    );
    expect(st.sides.p2.mons.every((m) => !m.placeholder)).toBe(true); // both placeholders were replaced
    expect(st.sides.p2.mons.map((m) => [m.name, m.active, m.placeholder])).toEqual([
      ['Charizard', false, false],
      ['Venusaur', true, false],
    ]);

    st = applyChunk(st, chunk('|drag|p2a: Charizard|Charizard, F|250/298', '|replace|p2a: Charizard|Charizard-Mega-Y, F|250/298'));
    expect(st.sides.p2.mons.map((m) => [m.name, m.species, m.active, m.hp])).toEqual([
      ['Charizard', 'Charizard-Mega-Y', true, 250],
      ['Venusaur', 'Venusaur', false, 364],
    ]);
    expect(st.log.at(-1)?.text).toBe('Foe: Charizard was dragged out!');
  });

  it('adds a new mon if a switch species does not match any poke placeholder', () => {
    let st = started();
    st = applyChunk(st, '|switch|p2a: Zoroark|Zoroark-Hisui, M|250/250');
    expect(st.sides.p2.mons).toHaveLength(3);
    expect(st.sides.p2.mons.at(-1)).toMatchObject({ name: 'Zoroark', species: 'Zoroark-Hisui', active: true });
  });

  it('detailschange updates species and optional condition', () => {
    let st = started();
    st = applyChunk(st, '|switch|p1a: Pikachu|Pikachu, M|212/212');
    st = applyChunk(st, '|detailschange|p1a: Pikachu|Pikachu-Alola, M, shiny|180/212');
    expect(st.sides.p1.mons[0]).toMatchObject({
      name: 'Pikachu',
      species: 'Pikachu-Alola',
      shiny: true,
      hp: 180,
      maxhp: 212,
      active: true,
    });
  });
});

describe('HP, status, fainting, Tera and forme changes', () => {
  function activeBattle() {
    return applyChunk(
      initialBattleState('p1'),
      chunk(
        '|player|p1|Ash|',
        '|player|p2|Gary|',
        '|poke|p1|Pikachu, M|',
        '|poke|p2|Charizard, F|',
        '|poke|p2|Venusaur, F|',
        '|switch|p1a: Pikachu|Pikachu, M|212/212',
        '|switch|p2a: Charizard|Charizard, F|298/298',
      ),
    );
  }

  it('applies damage/heal/sethp conditions and only logs sourced HP changes', () => {
    let st = activeBattle();
    let before = st.log.length;
    st = applyChunk(st, '|-damage|p2a: Charizard|150/298 brn');
    expect(st.sides.p2.mons[0]).toMatchObject({ hp: 150, maxhp: 298, status: 'brn', fainted: false, hpKnown: true });
    expect(st.log.length).toBe(before); // unsourced chip damage is shown on the HP bar, not the log

    st = applyChunk(st, '|-damage|p2a: Charizard|150/298|[from] Stealth Rock');
    expect(st.log.at(-1)?.text).toBe('Foe: Charizard was hurt by Stealth Rock!');

    st = applyChunk(st, '|-damage|p2a: Charizard|50/298 brn|[from] brn');
    expect(st.log.at(-1)?.text).toBe('Foe: Charizard was hurt by its burn!');
    expect(st.sides.p2.mons[0]).toMatchObject({ hp: 50, status: 'brn' });

    st = applyChunk(st, '|-damage|p2a: Charizard|0 fnt');
    expect(st.sides.p2.mons[0]).toMatchObject({ hp: 0, fainted: true, active: true });

    st = applyChunk(st, chunk('|switch|p2a: Venusaur|Venusaur, F|364/364', '|-heal|p2a: Venusaur|250/364|[from] item: Leftovers'));
    expect(st.sides.p2.mons[1]).toMatchObject({ hp: 250, maxhp: 364, active: true });
    expect(st.log.at(-1)?.text).toBe('Foe: Venusaur restored HP with its Leftovers!');

    st = applyChunk(st, chunk('|-heal|p2a: Venusaur|300/364', '|-sethp|p2a: Venusaur|100/364'));
    expect(st.log.at(-2)?.text).toBe('Foe: Venusaur restored HP!');
    expect(st.log.at(-1)?.text).toBe('Foe: Venusaur’s HP was set!');
    expect(st.sides.p2.mons[1].hp).toBe(100);
  });

  it('updates statuses and curestatus messages', () => {
    let st = activeBattle();
    const cases: [string, string][] = [
      ['brn', 'was burned!'],
      ['par', 'is paralyzed! It may be unable to move!'],
      ['psn', 'was poisoned!'],
      ['tox', 'was badly poisoned!'],
      ['slp', 'fell asleep!'],
      ['frz', 'was frozen solid!'],
    ];
    for (const [code, text] of cases) {
      st = applyChunk(st, `|-status|p2a: Charizard|${code}`);
      expect(st.sides.p2.mons[0].status).toBe(code);
      expect(st.log.at(-1)?.text).toBe(`Foe: Charizard ${text}`);
    }
    st = applyChunk(st, '|-status|p2a: Charizard|mystery');
    expect(st.log.at(-1)?.text).toBe('Foe: Charizard was afflicted with mystery!');

    const cures: [string, string][] = [
      ['par', 'paralysis'],
      ['slp', 'sleep'],
      ['frz', 'being frozen'],
      ['brn', 'its burn'],
      ['psn', 'poison'],
      ['tox', 'poison'],
    ];
    for (const [code, text] of cures) {
      st = applyChunk(st, `|-status|p2a: Charizard|${code}`);
      st = applyChunk(st, `|-curestatus|p2a: Charizard|${code}`);
      expect(st.sides.p2.mons[0].status).toBe('');
      expect(st.log.at(-1)?.text).toBe(`Foe: Charizard recovered from ${text}!`);
    }
  });

  it('handles faint, Terastallize, and forme changes', () => {
    let st = activeBattle();
    st = applyChunk(st, '|-terastallize|p1a: Pikachu|Electric');
    expect(st.sides.p1.mons[0].terastallized).toBe('Electric');
    expect(st.log.at(-1)).toMatchObject({ kind: 'tera', text: 'You: Pikachu terastallized into the Electric type!' });

    const faint = applyChunk(activeBattle(), chunk('|faint|p2a: Charizard', '|-faint|p1a: Pikachu'));
    expect(faint.sides.p2.mons[0]).toMatchObject({ fainted: true, hp: 0, status: '' });
    expect(faint.sides.p1.mons[0]).toMatchObject({ fainted: true, hp: 0 });
    expect(faint.log.slice(-2).map((l) => l.text)).toEqual(['Foe: Charizard fainted!', 'You: Pikachu fainted!']);

    st = activeBattle();
    st = applyChunk(st, '|-formechange|p1a: Pikachu|Pikachu-Alola, M|[silent]');
    expect(st.sides.p1.mons[0].species).toBe('Pikachu-Alola');
    const logLen = st.log.length;
    st = applyChunk(st, '|-formechange|p1a: Pikachu|Pikachu, M');
    expect(st.sides.p1.mons[0].species).toBe('Pikachu');
    expect(st.log.length).toBe(logLen + 1);
    expect(st.log.at(-1)?.text).toBe('You: Pikachu transformed into Pikachu!');
  });

  it('updates the right mon when two mons share no nickname but target by ident', () => {
    const st = applyChunk(
      activeBattle(),
      chunk(
        '|-damage|p1a: Pikachu|100/212',
        '|-heal|p1a: Pikachu|150/212',
        '|-status|p1a: Pikachu|par',
        '|-curestatus|p1a: Pikachu|par',
      ),
    );
    expect(st.sides.p1.mons[0]).toMatchObject({ hp: 150, maxhp: 212, status: '' });
  });
});

describe('boost, weather, terrain, side conditions, items, abilities and chatty effects', () => {
  function activeBattle() {
    return applyChunk(
      initialBattleState('p1'),
      chunk(
        '|player|p1|Ash|',
        '|player|p2|Gary|',
        '|poke|p1|Pikachu, M|',
        '|poke|p2|Venusaur, F|',
        '|switch|p1a: Pikachu|Pikachu, M|212/212',
        '|switch|p2a: Venusaur|Venusaur, F|364/364',
        '|request|{"side":{"id":"p1","name":"Ash","pokemon":[{"ident":"p1: Pikachu","details":"Pikachu, M","condition":"212/212","active":true,"item":"lightball","moves":["thunderbolt"]},{"ident":"p1: Garchomp","details":"Garchomp, M","condition":"357/357","active":false,"item":"choicescarf","moves":["earthquake"]}]}}',
      ),
    );
  }

  it('describes boosts and stat resets', () => {
    let st = activeBattle();
    st = applyChunk(
      st,
      chunk(
        '|-boost|p1a: Pikachu|spa|1',
        '|-boost|p1a: Pikachu|spa|2',
        '|-unboost|p2a: Venusaur|atk|1',
        '|-unboost|p2a: Venusaur|def|2',
        '|-setboost|p2a: Venusaur|spe|3',
        '|-clearboost|p2a: Venusaur',
        '|-clearallboost|',
      ),
    );
    const texts = st.log.slice(-7).map((l) => l.text);
    expect(texts).toEqual([
      'You: Pikachu’s Sp. Atk rose!',
      'You: Pikachu’s Sp. Atk sharply rose!',
      'Foe: Venusaur’s Attack fell!',
      'Foe: Venusaur’s Defense sharply fell!',
      'Foe: Venusaur’s Speed was set to +3!',
      'Foe: Venusaur’s stat changes were removed!',
      'All stat changes were cleared!',
    ]);
  });

  it('describes weather and ignores upkeep ticks / unknown weather', () => {
    const st = applyChunk(
      activeBattle(),
      chunk(
        '|-weather|Sandstorm|[from] ability: Sand Stream',
        '|-weather|SunnyDay',
        '|-weather|RainDance',
        '|-weather|Snowscape|[from] ability: Snow Warning',
        '|-weather|Snow',
        '|-weather|Hail',
        '|-weather|Sandstorm|[upkeep]',
        '|-weather|Sandstorm|[upkeep]',
        '|-weather|SomethingElse',
      ),
    );
    const weatherLogs = st.log.slice(-6).map((l) => l.text);
    expect(weatherLogs).toEqual([
      'A sandstorm kicked up!',
      'The sunlight turned harsh!',
      'It started to rain!',
      'It started to snow!',
      'It started to snow!',
      'It started to hail!',
    ]);
  });

  it('describes terrains/rooms/fields and side conditions', () => {
    const st = applyChunk(
      activeBattle(),
      chunk(
        '|-fieldstart|move: Trick Room',
        '|-fieldstart|move: Electric Terrain|[upkeep]',
        '|-fieldstart|move: Electric Terrain',
        '|-fieldstart|move: Gravity',
        '|-fieldstart|move: Misty Terrain',
        '|-fieldstart|move: Grassy Terrain',
        '|-fieldstart|move: Psychic Terrain',
        '|-fieldstart|move: Magic Room',
        '|-fieldstart|move: Wonder Room',
        '|-fieldstart|move: Something Else',
        '|-fieldend|move: Trick Room|[upkeep]',
        '|-fieldend|move: Trick Room',
        '|-fieldend|move: Gravity',
        '|-fieldend|move: Something Else',
        '|-sidestart|p1: Ash|move: Stealth Rock',
        '|-sidestart|p2: Gary|move: Spikes',
        '|-sideend|p1: Ash|move: Stealth Rock',
        '|-sideend|p2: Gary|move: Spikes',
      ),
    );
    expect(st.log.slice(-15).map((l) => l.text)).toEqual([
      'Trick Room activated!',
      'An Electric Terrain formed!',
      'Gravity intensified!',
      'A Misty Terrain formed!',
      'A Grassy Terrain formed!',
      'A Psychic Terrain formed!',
      'Magic Room activated!',
      'Wonder Room activated!',
      'Something Else started!',
      'Trick Room ended!',
      'Gravity ended!',
      'Stealth Rock was set up on your side!',
      "Spikes was set up on the foe's side!",
      'Stealth Rock was removed from your side!',
      "Spikes was removed from the foe's side!",
    ]);
  });

  it('describes items, abilities, and start/end effects', () => {
    let st = activeBattle();
    st = applyChunk(
      st,
      chunk(
        '|-item|p1a: Pikachu|Light Ball',
        '|-enditem|p1a: Pikachu|Light Ball|[from] move: Knock Off',
        '|-ability|p2a: Venusaur|Overgrow',
        '|-endability|p2a: Venusaur|Overgrow',
        '|-start|p1a: Pikachu|move: Substitute',
        '|-start|p1a: Pikachu|move: Leech Seed',
        '|-start|p1a: Pikachu|move: Confusion',
        '|-start|p1a: Pikachu|item: Leftovers',
        '|-start|p1a: Pikachu|move: Unknown Move',
        '|-end|p1a: Pikachu|move: Substitute',
        '|-end|p1a: Pikachu|move: Leech Seed',
        '|-end|p1a: Pikachu|move: Unknown Move',
      ),
    );
    expect(st.log.slice(-9).map((l) => l.text)).toEqual([
      'You: Pikachu was revealed to hold Light Ball!',
      'You: Pikachu lost its Light Ball!',
      'Foe: Venusaur’s Overgrow!',
      'Foe: Venusaur’s Overgrow was suppressed!',
      'You: Pikachu put up a Substitute!',
      'You: Pikachu was seeded!',
      'You: Pikachu became confused!',
      "You: Pikachu's Substitute faded!",
      'You: Pikachu was freed from Leech Seed!',
    ]);
    expect(st.sides.p1.mons[0].item).toBeUndefined();
  });

  it('describes move secondary messages and cant reasons', () => {
    let st = activeBattle();
    const before = st.log.length;
    st = applyChunk(
      st,
      chunk(
        '|move|p1a: Pikachu|Thunderbolt|p2a: Venusaur|',
        '|-supereffective|p2a: Venusaur',
        '|-resisted|p2a: Venusaur',
        '|-immune|p2a: Venusaur',
        '|-crit|p2a: Venusaur',
        '|-miss|p1a: Pikachu',
        '|-fail|p2a: Venusaur',
        '|-ohko',
        '|-hitcount|p2a: Venusaur|1',
        '|-hitcount|p2a: Venusaur|3',
        '|-transform|p2a: Venusaur',
        '|cant|p1a: Pikachu|par',
        '|cant|p1a: Pikachu|slp',
        '|cant|p1a: Pikachu|frz',
        '|cant|p1a: Pikachu|flinch',
        '|cant|p1a: Pikachu|recharge',
        '|cant|p1a: Pikachu|Disable',
        '|cant|p1a: Pikachu|Taunt',
        '|cant|p1a: Pikachu|weird',
        '|cant|p1a: Pikachu|nopp',
        '|cant|p1a: Pikachu|move',
        '|cant|p1a: Pikachu|Attract',
      ),
    );
    const texts = st.log.slice(before).map((l) => l.text);
    expect(texts).toEqual([
      'You: Pikachu used Thunderbolt!',
      'It’s super effective!',
      'It’s not very effective…',
      'It doesn’t affect the target…',
      'A critical hit!',
      'The attack missed!',
      'But it failed!',
      'It’s a one-hit KO!',
      'Hit 3 times!',
      'Foe: Venusaur transformed!',
      'You: Pikachu is paralyzed! It can’t move!',
      'You: Pikachu is fast asleep.',
      'You: Pikachu is frozen solid!',
      'You: Pikachu flinched!',
      'You: Pikachu must recharge!',
      'You: Pikachu can’t use its move!',
      'You: Pikachu can’t use status moves!',
      'You: Pikachu can’t move (weird)!',
      'You: Pikachu has no PP left!',
      'You: Pikachu can’t use its move!',
      'You: Pikachu is in love with its foe!',
    ]);
  });

  it('handles move fallbacks, turns, unknown/technical lines, and log helpers', () => {
    let st = activeBattle();
    const logBefore = st.log.length;
    st = applyChunk(
      st,
      chunk(
        '|move|p1a: Pikachu|Not A Real Move|p2a: Venusaur|',
        '|-supereffective|p2a: Venusaur',
        '|turn|4',
        '|t:|123456',
        '|gametype|singles',
        '|-anim|p1a: Pikachu|Substitute|p1a: Pikachu|',
        '|-activate|p1a: Pikachu|ability: Static',
        '|-nothing',
        '|-prepare|p1a: Pikachu|Focus Punch',
        '|whatever|p1|p2',
        'not a protocol line',
        '',
      ),
    );
    expect(st.turn).toBe(4);
    expect(st.log.slice(logBefore).map((l) => l.text)).toEqual([
      'You: Pikachu used Not A Real Move!',
      'It’s super effective!',
      'Turn 4',
    ]);
    expect(st.log.at(-1)).toMatchObject({ kind: 'turn' });

    const noticed = addNotice(st, 'info', 'Opponent disconnected.');
    expect(noticed).not.toBe(st);
    expect(noticed.log.at(-1)).toMatchObject({ kind: 'info', text: 'Opponent disconnected.' });
    expect(noticed.log.at(-1)!.id).toBe(st.logSeq + 1);
    expect(notice(noticed, 'good', 'Back again.')).toMatchObject({ logSeq: st.logSeq + 2 });
  });

  it('caps the log at 220 entries while preserving increasing ids', () => {
    let st = initialBattleState();
    for (let i = 0; i < 260; i++) st = addNotice(st, 'info', `line ${i}`);
    expect(st.log).toHaveLength(220);
    expect(st.log[0].text).toBe('line 40');
    expect(st.log.at(-1)?.text).toBe('line 259');
    expect(st.logSeq).toBe(260);
  });
});

describe('win, tie, over results and outcomes', () => {
  function withNames(mySide: 'p1' | 'p2' = 'p1') {
    return applyChunk(
      initialBattleState(mySide),
      chunk(
        '|player|p1|Ash|',
        '|player|p2|Gary|',
        '|request|{"side":{"id":"p1","name":"Ash","pokemon":[{"ident":"p1: Pikachu","details":"Pikachu, M","condition":"100/100","active":true,"moves":["thunderbolt"]}]}}',
      ),
    );
  }

  it('maps |win| names to seats and sets the outcome for both perspectives', () => {
    const base = withNames('p1');
    const st1 = applyChunk(base, chunk('|win|Ash', '|t:|999'));
    expect(st1).toMatchObject({ finished: true, finishedReason: 'battle', winnerSeat: 'p1', request: null });
    expect(st1.log.at(-1)).toMatchObject({ kind: 'win', text: '🏆 Ash wins!' });
    expect(battleOutcome(st1)).toBe('win');

    const st2 = applyChunk({ ...base, mySide: 'p2' }, '|win|Ash');
    expect(st2.winnerSeat).toBe('p1');
    expect(battleOutcome(st2)).toBe('lose');

    const st3 = applyChunk({ ...base, mySide: 'p2' }, '|win|Gary');
    expect(st3.winnerSeat).toBe('p2');
    expect(battleOutcome(st3)).toBe('win');
  });

  it('handles unknown winner names and ties', () => {
    const base = withNames('p1');
    const unknown = applyChunk(base, '|win|Nobody');
    expect(unknown).toMatchObject({ finished: true, finishedReason: 'battle', winnerSeat: null });
    expect(battleOutcome(unknown)).toBe('tie');

    const tie = applyChunk(base, '|tie');
    expect(tie).toMatchObject({ finished: true, finishedReason: 'tie', winnerSeat: null, request: null });
    expect(tie.log.at(-1)).toMatchObject({ kind: 'win', text: 'The battle ended in a tie!' });
    expect(battleOutcome(tie)).toBe('tie');
  });

  it('applyOver handles forfeits from either side, ties, errors and normal battles', () => {
    const base = withNames('p1');
    const lost = applyOver(base, { winnerSeat: 'p2', reason: 'forfeit', forfeitedBy: 'p1' });
    expect(lost).toMatchObject({ finished: true, finishedReason: 'forfeit', winnerSeat: 'p2', forfeitedBy: 'p1' });
    expect(lost.log.at(-1)?.text).toBe('You forfeited the battle.');
    expect(battleOutcome(lost)).toBe('lose');

    const won = applyOver({ ...base, mySide: 'p2' }, { winnerSeat: 'p2', reason: 'forfeit', forfeitedBy: 'p1' });
    expect(won.log.at(-1)?.text).toBe('Your opponent forfeited the battle.');
    expect(battleOutcome(won)).toBe('win');

    const tie = applyOver(base, { winnerSeat: null, reason: 'tie' });
    expect(tie).toMatchObject({ finished: true, finishedReason: 'tie', winnerSeat: null });
    expect(battleOutcome(tie)).toBe('tie');

    const err = applyOver(base, { winnerSeat: null, reason: 'error' });
    expect(err).toMatchObject({ finished: true, finishedReason: 'error', winnerSeat: null });
    expect(err.log.at(-1)?.text).toBe('The battle ended because of an error.');
    expect(battleOutcome(err)).toBe('tie');

    const normal = applyChunk(base, '|win|Ash');
    const afterOver = applyOver(normal, { winnerSeat: 'p1', reason: 'battle' });
    expect(afterOver.finishedReason).toBe('battle');
    expect(afterOver.log.filter((l) => l.kind === 'win')).toHaveLength(1);
    expect(battleOutcome(afterOver)).toBe('win');
    expect(battleOutcome(base)).toBeNull();
  });

  it('does not mutate the previous state object', () => {
    const base = withNames('p1');
    const snapshot = JSON.stringify(base);
    applyChunk(base, chunk('|-damage|p1a: Pikachu|50/100', '|turn|2', '|win|Ash'));
    applyOver(base, { winnerSeat: 'p2', reason: 'forfeit', forfeitedBy: 'p1' });
    addNotice(base, 'info', 'hello');
    expect(JSON.stringify(base)).toBe(snapshot);
  });
});

describe('battle animation cues (parseBattleFx)', () => {
  it('turns a move line into an attacker/target cue with move type and category', () => {
    expect(parseBattleFx('|move|p1a: Pikachu|Thunderbolt|p2a: Charizard')).toEqual([
      {
        kind: 'move',
        side: 'p1',
        targetSide: 'p2',
        move: 'Thunderbolt',
        moveType: 'Electric',
        category: 'Special',
      },
    ]);
  });

  it('handles self-targeting moves, unknown move names, and missing targets', () => {
    expect(parseBattleFx(chunk('|move|p2a: Lugia|Calm Mind|p2a: Lugia', '|move|p1a: X|Zzzzzz|'))).toEqual([
      { kind: 'move', side: 'p2', targetSide: 'p2', move: 'Calm Mind', moveType: 'Psychic', category: 'Status' },
      { kind: 'move', side: 'p1', targetSide: 'p1', move: 'Zzzzzz', moveType: undefined, category: undefined },
    ]);
  });

  it('keeps the exact order of move, effect, hit, status, boost, heal, Tera and faint cues', () => {
    const fx = parseBattleFx(
      chunk(
        '|move|p1a: Pikachu|Thunderbolt|p2a: Charizard',
        '|-resisted|p2a: Charizard',
        '|-damage|p2a: Charizard|150/298 par',
        '|-status|p2a: Charizard|par',
        '|-boost|p1a: Pikachu|spa|2',
        '|-unboost|p2a: Charizard|def|1',
        '|-heal|p1a: Pikachu|100/212|[from] item: Leftovers',
        '|-terastallize|p1a: Pikachu|Electric',
        '|-faint|p2a: Charizard',
      ),
    );
    expect(fx).toEqual([
      {
        kind: 'move',
        side: 'p1',
        targetSide: 'p2',
        move: 'Thunderbolt',
        moveType: 'Electric',
        category: 'Special',
      },
      { kind: 'effect', text: 'NOT VERY EFFECTIVE…', tone: 'info' },
      { kind: 'hit', side: 'p2' },
      { kind: 'status', side: 'p2', text: 'PAR', tone: 'bad' },
      { kind: 'boost', side: 'p1', text: 'Sp. Atk ▲×2', tone: 'good' },
      { kind: 'boost', side: 'p2', text: 'Defense ▼', tone: 'bad' },
      { kind: 'heal', side: 'p1' },
      { kind: 'tera', side: 'p1', text: 'Electric', tone: 'tera' },
      { kind: 'faint', side: 'p2' },
    ]);
  });

  it('maps every effect banner text and tone', () => {
    const fx = parseBattleFx(
      chunk(
        '|-supereffective|p2a: X',
        '|-crit|p2a: X',
        '|-resisted|p2a: X',
        '|-immune|p2a: X',
        '|-miss|p1a: X',
        '|-fail|p1a: X',
        '|-ohko',
        '|-hitcount|p2a: X|1',
        '|-hitcount|p2a: X|4',
      ),
    );
    expect(fx).toEqual([
      { kind: 'effect', text: 'SUPER EFFECTIVE!', tone: 'good' },
      { kind: 'effect', text: 'CRITICAL HIT!', tone: 'good' },
      { kind: 'effect', text: 'NOT VERY EFFECTIVE…', tone: 'info' },
      { kind: 'effect', text: 'NO EFFECT', tone: 'info' },
      { kind: 'effect', text: 'MISSED!', tone: 'info' },
      { kind: 'effect', text: 'BUT IT FAILED!', tone: 'bad' },
      { kind: 'effect', text: 'ONE-HIT KO!', tone: 'good' },
      { kind: 'effect', text: 'HIT 4 TIMES!', tone: 'info' },
    ]);
  });

  it('emits faint cues for both |faint| and |-faint| and ignores non-visual lines', () => {
    const fx = parseBattleFx(
      chunk(
        '|t:|123',
        '|player|p1|Ash|',
        '|request|{"wait":true}',
        '|-anim|p1a: X|Substitute|p1a: X|',
        '|-activate|p1a: X|ability: Static',
        '|-boost|p1a: X|atk|1',
        '|-damage|p2a: X|50/100',
        '|-heal|p2a: X|80/100',
        'faint|p1a: X',
        '|faint|p1a: X',
        '|-faint|p2a: Y',
        '|-damage|',
        '|-boost||atk|1',
      ),
    );
    expect(fx).toEqual([
      { kind: 'boost', side: 'p1', text: 'Attack ▲', tone: 'good' },
      { kind: 'hit', side: 'p2' },
      { kind: 'heal', side: 'p2' },
      { kind: 'faint', side: 'p1' },
      { kind: 'faint', side: 'p2' },
    ]);
  });

  it('handles malformed and empty chunks without throwing', () => {
    expect(parseBattleFx('')).toEqual([]);
    expect(parseBattleFx('not protocol at all')).toEqual([]);
    expect(parseBattleFx('|move|')).toEqual([
      { kind: 'move', side: 'p1', targetSide: 'p1', move: '', moveType: undefined, category: undefined },
    ]);
  });
});

describe('spectator transcripts, timeout results and the battle timer state', () => {
  const spectator = applyChunk(
    initialBattleState(null),
    chunk(
      '|player|p1|Ash|',
      '|player|p2|Gary|',
      '|switch|p1a: Lugia|Lugia, M|100/100',
      '|switch|p2a: Magikarp|Magikarp, M|10/10',
      '|turn|1',
    ),
  );

  it('uses trainer names instead of You/Foe when there is no mySide', () => {
    expect(spectator.mySide).toBeNull();
    expect(spectator.log.map((l) => l.text)).toEqual(
      expect.arrayContaining(['Ash: Lugia was sent out!', 'Gary: Magikarp was sent out!', 'Turn 1']),
    );
    expect(spectator.log.some((l) => l.text.startsWith('You:') || l.text.startsWith('Foe:'))).toBe(false);
  });

  it('handles timeout endings from player and spectator perspectives', () => {
    const timed = applyOver(spectator, { winnerSeat: 'p1', reason: 'timeout', timedOutBy: 'p2' });
    expect(timed).toMatchObject({
      finished: true,
      finishedReason: 'timeout',
      winnerSeat: 'p1',
      timedOutBy: 'p2',
      forfeitedBy: null,
    });
    expect(timed.log.at(-1)?.text).toBe('Gary ran out of time.');
    expect(battleOutcome(timed)).toBe('win');

    const lost = applyOver({ ...spectator, mySide: 'p2' }, { winnerSeat: 'p1', reason: 'timeout', timedOutBy: 'p2' });
    expect(lost.finishedReason).toBe('timeout');
    expect(lost.log.at(-1)?.text).toBe('You ran out of time.');
    expect(battleOutcome(lost)).toBe('lose');

    const won = applyOver({ ...spectator, mySide: 'p1' }, { winnerSeat: 'p1', reason: 'timeout', timedOutBy: 'p2' });
    expect(won.log.at(-1)?.text).toBe('Your opponent ran out of time.');
    expect(battleOutcome(won)).toBe('win');

    const unknown = applyOver(spectator, { winnerSeat: 'p1', reason: 'timeout' });
    expect(unknown.log.at(-1)?.text).toBe('The battle ended because a trainer ran out of time.');
  });

  it('words forfeits for spectators without a seat', () => {
    const ended = applyOver(spectator, { winnerSeat: 'p1', reason: 'forfeit', forfeitedBy: 'p2' });
    expect(ended.finishedReason).toBe('forfeit');
    expect(ended.log.at(-1)?.text).toBe('Gary forfeited the battle.');
    expect(battleOutcome(ended)).toBe('win');
    const tie = applyChunk(initialBattleState(null), '|tie');
    expect(battleOutcome(tie)).toBe('tie');
  });

  it('formats timer banks as m:ss and rounds up remaining time', () => {
    expect(DEFAULT_TIMER_STATE).toEqual({
      enabled: false,
      remaining: { p1: 0, p2: 0 },
      running: { p1: false, p2: false },
      baseMs: 150000,
      bonusMs: 15000,
    });
    expect(formatBattleTime(150000)).toBe('2:30');
    expect(formatBattleTime(149001)).toBe('2:30');
    expect(formatBattleTime(149000)).toBe('2:29');
    expect(formatBattleTime(61000)).toBe('1:01');
    expect(formatBattleTime(999)).toBe('0:01');
    expect(formatBattleTime(0)).toBe('0:00');
    expect(formatBattleTime(-500)).toBe('0:00');
    expect(formatBattleTime(Number.NaN)).toBe('0:00');
  });

  it('initializes timeout fields on fresh battle states', () => {
    expect(initialBattleState(null)).toMatchObject({ finishedReason: null, timedOutBy: null });
    expect(resetForRematch({ ...spectator, timedOutBy: 'p1', finished: true }).timedOutBy).toBeNull();
  });
});

describe('team paste fixture used by integration tests', () => {
  it('is a non-empty Showdown paste', () => {
    expect(TEAM_STURDY).toContain('Lugia @ Leftovers');
    expect(TEAM_STURDY.split('\n\n')).toHaveLength(2);
  });
});
