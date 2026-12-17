import * as curfew from './curfew.mjs';
import * as hex from './hex.mjs';
import * as runes from './rune-paint.mjs';

export const games = Object.freeze({curfew, hex, runes});
export const hz = 30;
export const maxTicks = 3 * 60 * hz;
export const validGame = id => Object.hasOwn(games,id);

export function challenge(id, time = Date.now()) {
  const date = new Date(time);
  if (id !== 'runes') date.setUTCDate(date.getUTCDate() - (date.getUTCDay()+6)%7);
  const period = date.toISOString().slice(0,10);
  let seed = 2166136261;
  for (const char of 'draconia-1/'+id+'/'+period) seed = Math.imul(seed ^ char.charCodeAt(0),16777619) >>> 0;
  return {period,seed};
}

export function validTape(tape,ticks) {
  if (!Number.isInteger(ticks) || ticks<1 || ticks>maxTicks || !Array.isArray(tape) || tape.length>ticks) return false;
  let previous=-1, mask=0;
  for (const action of tape) {
    if (!Array.isArray(action) || action.length!==2) return false;
    const [frame,value]=action;
    if (!Number.isInteger(frame) || frame<=previous || frame>=ticks ||
        !Number.isInteger(value) || value<0 || value>15 || value===mask) return false;
    previous=frame; mask=value;
  }
  return true;
}

export function verifyReplay(id,seed,tape,ticks) {
  if (!validGame(id) || id==='runes' || !validTape(tape,ticks)) return null;
  const engine=games[id], state=engine.create(seed);
  let index=0, mask=0;
  for (let frame=0; frame<ticks; frame++) {
    if (tape[index]?.[0]===frame) mask=tape[index++][1];
    engine.step(state,mask,frame);
    const outcome=engine.result(state);
    if (outcome) return frame+1===ticks ? outcome : null;
  }
  return null;
}
export function displayScore(id,score,level=0) {
  if (id==='runes') return level+'/10 · '+(score/1000).toFixed(3)+' s';
  if (id==='hex') return Math.round(score).toLocaleString('en-GB')+' pts';
  const cs=Math.round(score/10);
  return Math.floor(cs/6000)+':'+String(Math.floor(cs/100)%60).padStart(2,'0')+'.'+String(cs%100).padStart(2,'0');
}
