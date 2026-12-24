import { describe, expect, it } from 'vitest';
import { buildReferences, matchReference, distance, handMask, validDataset } from './sign-matching';
const hand=(shape:number,left=false)=>Array.from({length:126},(_,i)=> (left ? i>=63 : i<63) && i%63>=3 ? Math.sin(i*.9+shape)*.7 : 0);
describe('sign rejection',()=>{
  const a=hand(0),b=hand(1.7);
  const refs=buildReferences({Hello:[a,a.map(v=>v===0?0:v+.01)],Thanks:[b]});
  it('accepts a recorded sign and small tracking jitter',()=>{expect(matchReference(refs,a,'Hello')).toBe(true);expect(matchReference(refs,a.map(v=>v===0?0:v+.005),'Hello')).toBe(true);});
  it('rejects unknown poses even if the classifier says Hello',()=>{expect(matchReference(refs,hand(.7),'Hello')).toBe(false);});
  it('rejects the wrong hand and extra hands',()=>{expect(matchReference(refs,hand(0,true),'Hello')).toBe(false);expect(distance(a,a.map((v,i)=>i>=63?b[i-63]??0:v))).toBe(Infinity);});
  it('rejects a classifier label that disagrees with samples',()=>{expect(matchReference(refs,b,'Hello')).toBe(false);});
  it('rejects collected background poses',()=>{expect(matchReference(buildReferences({Hello:[a],__none__:[b]}),b,'Hello')).toBe(false);});
  it('does not accept empty or malformed datasets',()=>{expect(matchReference([],a,'Hello')).toBe(false);expect(validDataset({Hello:[[1,2]]})).toBe(false);expect(validDataset({Hello:[a]})).toBe(true);expect(handMask(a)).toBe(1);});
});
