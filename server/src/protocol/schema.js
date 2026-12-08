// Message schemas extracted from the client (Il2CppDumper dump.cs): field order
// and types for every BaseMessage subclass. Used to build valid default
// responses for requests the server does not implement yet.
const { XWriter } = require('./xbuffer');
const classes = require('./schema.json');

// Subclasses the dump lists without their own entry: a subclass is encoded
// as its base object followed by an object holding its own fields
// (CacheStationInfo.Read calls PetStationInfo.Read first).
classes['Message.Championship.CacheStationInfo'] = { ns: 'Message.Championship', cls: 'CacheStationInfo', base: 'PetStationInfo',
  fields: [{ name: 'petList', type: 'List<LookPetInfo>' }], id: null };

const byId = new Map();
const byName = new Map();
for (const [key, c] of Object.entries(classes)) {
  c.key = key;
  if (c.id != null) byId.set(c.id, c);
  if (!byName.has(c.cls)) byName.set(c.cls, []);
  byName.get(c.cls).push(c);
}

// Requests whose response is not named Res<same suffix>.
const RESPONSE_OVERRIDES = {
  ReqInitFuncList: 'ResFuncList',
  ReqInitRedDot: 'ResRedDot',
  ClientHeartBeat: 'ServerHeartBeat',
  ReqDungonBoundInfo: 'ResDungeonInfo',
};

// Shared types that also exist under the same name in another namespace
// (e.g. Message.SoloTower.ItemInfo has different fields).
const PREFERRED_NS = {
  ItemInfo: 'Message.Bag',
  TaskInfo: 'Message.Task',
  RoleInfo: 'Message.Login',
};

function resolve(typeName, ns) {
  const list = byName.get(typeName);
  if (!list) return null;
  return list.find((c) => c.ns === ns)
    || list.find((c) => c.ns === PREFERRED_NS[typeName])
    || list[0];
}

function responseFor(reqId) {
  const req = byId.get(reqId);
  if (!req) return null;
  const resName = RESPONSE_OVERRIDES[req.cls] || 'Res' + req.cls.replace(/^Req/, '');
  const res = resolve(resName, req.ns);
  if (res && res.ns === req.ns && res.id != null) return res;
  // No guess from the id (reqId - 100 is often an unrelated message: for
  // ReqClickDefaultRedDot it is ResLevelUp, which set the role level to 0).
  return null;
}

const PRIMITIVES = {
  int: (w) => w.int(0),
  long: (w) => w.long(0),
  short: (w) => w.short(0),
  byte: (w) => w.byte(0),
  bool: (w) => w.bool(false),
  float: (w) => w.int(0),
  double: (w) => w.long(0),
  string: (w) => w.string(''),
};

// Writes the default value of one field. Returns false if the type is unknown.
function writeDefault(w, field, ns, depth, overrides) {
  const t = field.type;
  if (overrides && Object.prototype.hasOwnProperty.call(overrides, field.name)) {
    if (field.opt) {
      if (overrides[field.name] == null) { w.byte(0); return true; }
      w.byte(1);
    }
    return writeValue(w, t, overrides[field.name], ns, depth);
  }
  if (field.opt) { w.byte(0); return true; }
  if (PRIMITIVES[t]) { PRIMITIVES[t](w); return true; }
  if (t === 'byte[]') { w.int(0); return true; }
  if (t.startsWith('List<') || t.endsWith('[]')) { w.short(0); return true; }
  const c = resolve(t, ns);
  if (!c) return false;
  w.byte(1);
  writeObject(w, c, depth + 1);
  return true;
}

function writeValue(w, t, v, ns, depth) {
  switch (t) {
    case 'int': w.int(v); return true;
    case 'long': w.long(v); return true;
    case 'short': w.short(v); return true;
    case 'byte': w.byte(v); return true;
    case 'bool': w.bool(v); return true;
    case 'string': w.string(v); return true;
    case 'float': { const b = Buffer.alloc(4); b.writeFloatBE(Number(v) || 0, 0); w.raw(b); return true; }
    case 'byte[]': { const b = Buffer.isBuffer(v) ? v : Buffer.alloc(0); w.int(b.length); w.raw(b); return true; }
    default: break;
  }
  const m = /^List<(.+)>$/.exec(t);
  if (m) {
    const items = v || [];
    w.short(items.length);
    for (const item of items) {
      // Pre-encoded element (polymorphic subclasses such as LifeAction).
      if (Buffer.isBuffer(item)) { w.raw(item); continue; }
      if (!writeValue(w, m[1], item, ns, depth) && !writeClassValue(w, m[1], item, ns, depth)) return false;
    }
    return true;
  }
  return writeClassValue(w, t, v, ns, depth);
}

// Nested message value: type tag byte, then length-prefixed object.
function writeClassValue(w, t, v, ns, depth) {
  const c = resolve(t, ns);
  if (!c) return false;
  w.byte(1);
  if (c.base) {
    const b = encodeFields(resolve(c.base, c.ns), depth + 1, v || {}, true);
    w.nested(b.count, (o) => o.raw(b.body));
  }
  const { count, body } = encodeFields(c, depth + 1, v || {}, true);
  w.nested(count, (o) => o.raw(body));
  return true;
}

// Collects as many leading fields as can be encoded. The depth limit only
// stops recursion into default values; explicit values (fight replays go
// 6 levels deep) are always encoded.
function encodeFields(c, depth, overrides, explicit = false) {
  const body = new XWriter();
  let count = 0;
  if (depth <= 4 || (explicit && depth <= 16)) {
    for (const f of c.fields) {
      const fw = new XWriter();
      if (!writeDefault(fw, f, c.ns, depth, overrides)) break;
      body.raw(fw.toBuffer());
      count++;
    }
  }
  return { count, body: body.toBuffer() };
}

function writeObject(w, c, depth) {
  if (c.base) writeObject(w, resolve(c.base, c.ns), depth);
  const { count, body } = encodeFields(c, depth);
  w.nested(count, (o) => o.raw(body));
}

// Builds a top-level message body: UniId, mask, fields.
function buildMessage(c, uniId, overrides) {
  const { count, body } = encodeFields(c, 0, overrides, true);
  const w = new XWriter();
  w.int(uniId);
  w.fieldMask(count);
  w.raw(body);
  return w.toBuffer();
}

const READERS = {
  int: (r) => r.int(),
  long: (r) => Number(r.long()),
  short: (r) => r.short(),
  byte: (r) => r.byte(),
  bool: (r) => r.bool(),
  string: (r) => r.string(),
};

// Parses a request body (after UniId) into { field: value } for primitive
// fields and lists of primitives; stops at the first unsupported field.
function parseMessage(c, r) {
  const out = {};
  try {
    const count = r.fieldMask();
    for (const f of c.fields.slice(0, count)) {
      if (f.opt && !r.byte()) continue;
      const m = /^List<(.+)>$/.exec(f.type);
      if (READERS[f.type]) out[f.name] = READERS[f.type](r);
      else if (m && READERS[m[1]]) {
        const n = r.short();
        out[f.name] = [];
        for (let i = 0; i < n; i++) out[f.name].push(READERS[m[1]](r));
      } else break;
    }
  } catch (e) { /* truncated body */ }
  return out;
}

// Standalone object bytes (as XBufferFix.ReadBytes data read back with the
// object's Read(buffer, 0)): length-prefixed fields, no type tag.
function encodeObject(typeName, v, ns) {
  const w = new XWriter();
  writeClassValue(w, typeName, v, ns, 0);
  return w.toBuffer().subarray(1);
}

module.exports = { encodeObject, byId, responseFor, buildMessage, resolve, parseMessage };
