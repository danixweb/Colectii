// Evidențiere cu culori: reguli pe valoarea unui câmp (fond + text), aplicate în listă și în formular.
// Regulă: { op, a, b, bg, fg }. Pentru un câmp se aplică prima regulă îndeplinită.
import { show, toRaw, getVal, isEmpty, compareVals, equalVals, parseValue, can, ftype } from './fields.js';
import { norm, todayISO } from './format.js';

const NUM = ['int', 'decimal', 'currency', 'formula', 'autonumber'];
const DATES = ['date', 'datetime'];
const MEDIA = ['photo', 'signature', 'password'];

export const DEFAULT_COLORS = { bg: '#7a1f2b', fg: '#ffffff' };
// doar culori #rrggbb (valorile ajung în stilul paginii; un fișier de structură poate veni din altă parte)
const hex = (c, def) => (/^#[0-9a-f]{6}$/i.test(String(c)) ? c : def);

// Condițiile potrivite tipului câmpului: [[op, etichetă, nr. valori]]
export function ruleOps(f) {
  const t = ftype(f);
  if (t === 'bool') return [['true', 'este Da', 0], ['false', 'este Nu', 0]];
  if (MEDIA.includes(t)) return [['empty', 'lipsește', 0], ['notempty', 'există', 0]];
  const ops = [];
  if (can.minmax(t)) ops.push(['range', 'în afara limitelor (min / max din Validare)', 0]);
  if (NUM.includes(t) || DATES.includes(t) || t === 'time') {
    ops.push(['lt', 'mai mic decât', 1], ['gt', 'mai mare decât', 1], ['between', 'între', 2], ['eq', 'egal cu', 1]);
  }
  if (DATES.includes(t)) ops.push(['past', 'data a trecut (înainte de azi)', 0], ['today', 'este azi', 0], ['future', 'este în viitor', 0]);
  if (!NUM.includes(t) && !DATES.includes(t) && t !== 'time') ops.push(['eq', 'este egal cu', 1], ['contains', 'conține', 1]);
  ops.push(['empty', 'este gol', 0], ['notempty', 'nu este gol', 0]);
  return ops;
}

// Câmpul folosit pentru a introduce valoarea unei reguli.
export function ruleValueField(f, op) {
  let type = ftype(f);
  if (['formula', 'autonumber'].includes(type)) type = 'decimal';
  if (['textarea', 'gps', 'email', 'url'].includes(type)) type = 'text';
  const list = f.list?.on && op === 'eq' ? { ...f.list, multi: false, allowNew: false } : { on: false, values: [] };
  return { ...f, type, list, lookup: { on: false }, required: false, readOnly: false, def: { mode: 'none' }, prefix: '', suffix: '', boolStyle: 'switch' };
}

const limit = (f, key) => {
  if (f[key] === '' || f[key] == null) return null;
  const p = parseValue({ ...f, list: { on: false } }, String(f[key]));
  return p.error ? null : p.value;
};

export function ruleMatch(f, v, rule) {
  switch (rule.op) {
    case 'true': return v === true;
    case 'false': return v !== true;
    case 'empty': return isEmpty(v);
    case 'notempty': return !isEmpty(v);
  }
  if (isEmpty(v)) return false;
  switch (rule.op) {
    case 'range': {
      const mn = limit(f, 'min'), mx = limit(f, 'max');
      return (mn != null && compareVals(v, mn) < 0) || (mx != null && compareVals(v, mx) > 0);
    }
    case 'lt': return !isEmpty(rule.a) && compareVals(v, rule.a) < 0;
    case 'gt': return !isEmpty(rule.a) && compareVals(v, rule.a) > 0;
    case 'between': return (isEmpty(rule.a) || compareVals(v, rule.a) >= 0) && (isEmpty(rule.b) || compareVals(v, rule.b) <= 0);
    case 'eq':
      if (isEmpty(rule.a)) return false;
      return Array.isArray(v) ? v.some(x => equalVals(x, rule.a)) : equalVals(v, rule.a);
    case 'contains': return !isEmpty(rule.a) && norm(show(f, v)).includes(norm(toRaw(f, rule.a)));
    case 'past': case 'today': case 'future': {
      const d = String(v).slice(0, 10), today = todayISO();
      return rule.op === 'past' ? d < today : rule.op === 'today' ? d === today : d > today;
    }
    default: return false;
  }
}

// Culorile pentru valoarea unui câmp, sau null.
export function ruleColors(f, v) {
  for (const rule of f.rules || []) if (ruleMatch(f, v, rule)) return { bg: hex(rule.bg, DEFAULT_COLORS.bg), fg: hex(rule.fg, DEFAULT_COLORS.fg) };
  return null;
}
export const recordColors = (t, rec, f) => (f.rules?.length ? ruleColors(f, getVal(t, rec, f)) : null);

export function ruleLabel(f, rule) {
  const op = ruleOps(f).find(o => o[0] === rule.op);
  if (!op) return rule.op;
  const vf = ruleValueField(f, rule.op);
  if (op[2] === 2) return `${op[1]} ${show(vf, rule.a) || '…'} și ${show(vf, rule.b) || '…'}`;
  if (op[2] === 1) return `${op[1]} ${show(vf, rule.a) || '…'}`;
  return op[1];
}
