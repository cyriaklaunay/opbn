# Builds server/src/gamedata/battle-data.json from the client config tables
# (t_skillBean, t_effectBean, t_buffBean, t_conditionBean, t_triggerBean,
# t_rangeBean): the data the battle engine (server/src/game/battle.js) runs on.
import sys, json
sys.path.insert(0, __file__.rsplit('/', 1)[0])
import tbl
cfg, out = sys.argv[1], sys.argv[2]
def rows(name, cols):
    names, rs = tbl.load(cfg + '/' + name)
    return {r['t_id']: [r[c] for c in cols] for r in rs}
data = {
  'skills': rows('t_skillBean', ['t_type', 't_main_type', 't_condition_effects', 't_first_turn', 't_cold_turn', 't_trigger_tag', 't_lvl']),
  'effects': rows('t_effectBean', ['t_type', 't_effect_type', 't_condition_type', 't_conditions', 't_trigger', 't_range', 't_buff',
      't_probability', 't_probability_grow', 't_val_base', 't_show', 't_val_grow', 't_trigger_count', 't_int1', 't_int2', 't_int3',
      't_hit', 't_str', 't_str1', 't_global', 't_trigger_roundCount']),
  'buffs': rows('t_buffBean', ['t_type', 't_effect_type', 't_debuff', 't_disperse', 't_ctrl', 't_steal', 't_dead_stay', 't_mutex',
      't_overlay', 't_add_max', 't_turn', 't_int1', 't_int2', 't_str1', 't_str2', 't_str3', 't_number', 't_v_icon', 't_v_effect']),
  'conditions': rows('t_conditionBean', ['t_type', 't_range', 't_all', 't_int1', 't_int2', 't_str']),
  'triggers': rows('t_triggerBean', ['t_type', 't_range', 't_int1', 't_int2', 't_dead_trigger', 't_freeze_trigger']),
  'ranges': rows('t_rangeBean', ['t_camp', 't_range', 't_condition', 't_count', 't_exclude', 't_int1', 't_int2', 't_str', 't_str1']),
}
# Only whether a buff has a visual matters.
for k, b in data['buffs'].items():
    b[17] = 1 if (b[17] or b[18]) else 0
    del b[18]
json.dump(data, open(out, 'w'), separators=(',', ':'), ensure_ascii=False)
print({k: len(v) for k, v in data.items()})
