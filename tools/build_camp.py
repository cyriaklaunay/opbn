# Builds server/src/gamedata/camp-rules.json (faction soul, client CampSkill)
# from the client tables t_soul_lvBean (base level) and t_soul_gradeBean
# (stage), keyed camp*1000+level, and the globals 1300001-1300003.
import sys, json
sys.path.insert(0, __file__.rsplit('/', 1)[0])
import tbl
cfg, out = sys.argv[1], sys.argv[2]
_, lv = tbl.load(cfg + '/t_soul_lvBean')
_, gr = tbl.load(cfg + '/t_soul_gradeBean')
_, gl = tbl.load(cfg + '/t_globalBean')
g = {r['t_id']: r for r in gl}
data = {
  'maxLevel': g[1300001]['t_int_param'], 'maxStage': g[1300002]['t_int_param'], 'props': g[1300003]['t_string_param'],
  'levels': {r['t_id']: [r['t_attr'], r['t_item_con']] for r in lv},
  'stages': {r['t_id']: [r['t_limit'], r['t_attr'], r['t_pet_con'], r['t_item_con'], r['t_skill_lv'], r['t_range'], r['t_is_all'], r['t_skill_combat']] for r in gr},
}
json.dump(data, open(out, 'w'), separators=(',', ':'))
