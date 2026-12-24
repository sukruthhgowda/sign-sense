import {useStudio,addHit} from './studio';
import {cameraShape,recognizeStatic} from '@/lib/recognition';
import { useVoice } from './use-voice';
import shipped from '@/signsense-data.json?raw';
import { readLibrary } from '@/lib/library';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import { combineHands, type MLPState } from '@/lib/mlp';
import { buildMotionRefs, matchMotion, trainMotionTake, wristsOf, type MotionDataset, type MotionRef, type TimedFrame } from '@/lib/motion';
import { buildReferences, handMask, type Dataset, type Reference } from '@/lib/sign-matching';
const MOTION_KEY = 'signsense.motion.v1', DS_KEY = 'signsense.dataset.v2', MODEL_KEY = 'signsense.model.v2';
export const SAMPLE_COUNT = 90;
export const MOTION_READY_MS = 3000, MOTION_BUFFER_MS = 16000;
const EDGES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
export function useSignSense() {
  const studio=useStudio(), {palette,setStats}=studio;
  const videoRef = useRef<HTMLVideoElement>(null), canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarker = useRef<HandLandmarker | null>(null), stream = useRef<MediaStream | null>(null), raf = useRef(0), worker = useRef<Worker | null>(null), generation = useRef(0);
  const [status, setStatus] = useState<'idle'|'loading'|'running'|'error'>('idle');
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [clipped,setClipped]=useState(false);
  const [fps, setFps] = useState(0), [handsSeen, setHandsSeen] = useState(0);
  const [dataset, setDataset] = useState<Dataset>({}), [model, setModel] = useState<MLPState|null>(null);
  const dataRef = useRef<Dataset>({}), modelRef = useRef<MLPState|null>(null), references = useRef<Reference[]>([]);
  const [current, setCurrent] = useState<{ label: string; conf: number; hold?:number }|null>(null), [sentence, setSentence] = useState('');
  const [autoSpeak, setAutoSpeak] = useState(true), [threshold, setThreshold] = useState(.85), [holdMs, setHoldMs] = useState(900), [motionSeconds, setMotionSeconds] = useState(5);
  const settings = useRef({ autoSpeak, threshold, holdMs, motionSeconds }); settings.current = { autoSpeak, threshold, holdMs, motionSeconds };
  const [recording, setRecording] = useState<{ label:string; count:number; countdown:number }|null>(null);
  const recRef = useRef<{ label:string; buf:number[][]; start:number; last:number; mask:number|null }|null>(null);
  const [training, setTraining] = useState<{ epoch:number; acc:number }|null>(null);
  const [accuracy, setAccuracy] = useState<number|null>(null), [dirty, setDirty] = useState(false);
  const [motion, setMotion] = useState<MotionDataset>({}), motionRef = useRef<MotionDataset>({}), motionRefs = useRef<MotionRef[]>([]);
  const motionBuf = useRef<TimedFrame[]>([]), motionState = useRef({ cooldown: 0, last: 0, cand: '', hits: 0 });
  const [motionRec, setMotionRec] = useState<{ label:string; phase:'ready'|'capture'; left:number }|null>(null);
  const motionRecRef = useRef<{ label:string; start:number; frames:TimedFrame[] }|null>(null);
  const [source,setSource]=useState<'shared'|'browser'|'draft'>('shared');
  const [hasDraft,setHasDraft]=useState(false);
  const activeSource=useRef(source);
  const storageKey=(key:string)=>activeSource.current==='browser'?key:'draft.'+key;
  const [hasBrowserLibrary,setHasBrowserLibrary]=useState(false);
  const loadLibrary=(requested:typeof source)=>{
    const defaults=readLibrary(JSON.parse(shipped));
    const exists=!!(localStorage.getItem(DS_KEY)||localStorage.getItem(MOTION_KEY));
    const draft=!!(localStorage.getItem('draft.'+DS_KEY)||localStorage.getItem('draft.'+MOTION_KEY));
    const selected=requested==='browser'&&exists?'browser':requested==='draft'&&draft?'draft':'shared';
    const prefix=selected==='draft'?'draft.':'';
    const saved=localStorage.getItem(prefix+DS_KEY);
    const motions=localStorage.getItem(prefix+MOTION_KEY);
    const library=selected!=='shared'?readLibrary({
      dataset:saved?JSON.parse(saved):defaults.dataset,
      model:saved?JSON.parse(localStorage.getItem(prefix+MODEL_KEY)||'null'):defaults.model,
      motion:motions?JSON.parse(motions):defaults.motion,
    }):defaults;
    // Restore the bundled classifier only if background recording was the sole change.
    if (!library.model && library.dataset['__none__']?.length && defaults.model) {
      const { __none__: ignored, ...signs } = library.dataset;
      if (JSON.stringify(signs) === JSON.stringify(defaults.dataset)) {
        library.dataset = defaults.dataset;
        library.model = defaults.model;
      }
    }
    const {dataset:d,model:m,motion:md}=library;
    dataRef.current=d; references.current=buildReferences(d); setDataset(d);
    motionRef.current=md; motionRefs.current=buildMotionRefs(md); setMotion(md);
    modelRef.current=m; setModel(m);setDirty(false);setAccuracy(null);
    setHasBrowserLibrary(exists);setHasDraft(draft);setSource(selected);activeSource.current=selected;
    clearMotion();reset();
  };
  const switchLibrary=(next:typeof source)=>{
    try{
      loadLibrary(next);
      localStorage.setItem('signsense.source',next);
      setNotice('Library switched.');setError('');
    }catch{setError('Unable to switch libraries.');}
  };
  const canEdit=()=>{
    if(activeSource.current!=='shared'||(!localStorage.getItem('draft.'+DS_KEY)&&!localStorage.getItem('draft.'+MOTION_KEY)))return true;
    return window.confirm('Start a new copy of the shared signs? This replaces My edits. Cancel to keep them and switch to My edits in Sign library.');
  };
  const markLocal=()=>{
    if(activeSource.current==='shared'){
      activeSource.current='draft';
      setSource('draft');setHasDraft(true);
      // Drop stale categories from an older draft when starting from the shared copy.
      for(const key of [DS_KEY,MODEL_KEY,MOTION_KEY])localStorage.removeItem('draft.'+key);
    }
    localStorage.setItem('signsense.source',activeSource.current);
  };
  const clearMotion = () => {
    motionBuf.current=[];
    motionState.current={cooldown:0,last:0,cand:'',hits:0};
  };
  const saveMotion = (d: MotionDataset) => {
    clearMotion(); motionRef.current = d; motionRefs.current = buildMotionRefs(d); setMotion(d);
    try { markLocal();localStorage.setItem(storageKey(MOTION_KEY), JSON.stringify(d)); } catch { setError('Your device storage is full. Export your signs before removing any.'); }
  };
  const history = useRef<string[]>([]), stable = useRef({ label:'', since:0, committed:false });
  const reset = () => { history.current = []; stable.current = { label:'', since:0, committed:false }; setCurrent(null); };
  const saveDataset = (d: Dataset) => {
    dataRef.current = d; references.current = buildReferences(d); setDataset(d); setDirty(true); reset(); modelRef.current=null; setModel(null);
    try { markLocal();localStorage.removeItem(storageKey(MODEL_KEY)); localStorage.setItem(storageKey(DS_KEY), JSON.stringify(d)); } catch { setError('Your device storage is full. Export your signs before removing any.'); }
  };
  useEffect(() => {
    try {
      const preferred=localStorage.getItem('signsense.source');
      loadLibrary(preferred==='browser'||preferred==='draft'?preferred:'shared');
     } catch {
      const shared=readLibrary(JSON.parse(shipped));
      dataRef.current=shared.dataset;references.current=buildReferences(shared.dataset);setDataset(shared.dataset);
      motionRef.current=shared.motion;motionRefs.current=buildMotionRefs(shared.motion);setMotion(shared.motion);
      modelRef.current=shared.model;setModel(shared.model);
      setNotice('Local signs unavailable. Using the shared signs.');
    }
    return () => { generation.current++; cancelAnimationFrame(raf.current); stream.current?.getTracks().forEach(t => t.stop()); landmarker.current?.close(); worker.current?.terminate(); };
  }, []);
  const voice=useVoice();
  const {speak}=voice;
  const practice = useRef<((label:string,motion:boolean)=>void)|null>(null);
  const commit = useCallback((label:string,motion:boolean,conf:number) => {
    setStats(prev=>addHit(prev,{label,motion,conf}));
    if(practice.current){practice.current(label,motion);return;}
    const l = label.toLowerCase();
    setSentence(s => l === 'space' ? s+' ' : ['del','delete'].includes(l) ? s.slice(0,-1) : l === 'clear' ? '' : s + (label.length === 1 ? label : (s && !s.endsWith(' ') ? ' ' : '')+label+' '));
    if (settings.current.autoSpeak && !['space','del','delete','clear'].includes(l)) speak(label,true);
  }, [speak,setStats]);
  const loop = useCallback(() => {
    const v = videoRef.current, c = canvasRef.current, tracker = landmarker.current;
    if (!v || !c || !tracker) return;
    const ctx = c.getContext('2d'); if (!ctx) return;
    let lastVideo = -1, lastDetection = 0, uiTime = 0, frames = 0, fpsTime = performance.now(), smoothed: number[]|null = null;
    const tick = () => {
      raf.current = requestAnimationFrame(tick);
      const now = performance.now();
      if (v.readyState < 2 || v.currentTime === lastVideo || now-lastDetection < 33) return;
      lastVideo = v.currentTime; lastDetection = now;
      if (c.width !== v.videoWidth || c.height !== v.videoHeight) { c.width = v.videoWidth; c.height = v.videoHeight; }
      let res;
      try { res = tracker.detectForVideo(v, now); } catch { cancelAnimationFrame(raf.current); stream.current?.getTracks().forEach(t=>t.stop()); setStatus('error'); setError('Hand tracking stopped. Please restart the camera.'); return; }
      ctx.clearRect(0,0,c.width,c.height);
      const hands = res.landmarks ?? [];
      frames++;
      if (now-fpsTime > 1000) { setFps(Math.round(frames*1000/(now-fpsTime))); fpsTime=now; frames=0; }
      const updateUI = now-uiTime > 100;
      if (updateUI) { setClipped(hands.some(lm=>lm.some(p=>p.x<0||p.x>1||p.y<0||p.y>1)));setHandsSeen(hands.length); uiTime = now; }
      const rec = recRef.current;
      if (rec && now-rec.start > 25000) { recRef.current=null; setRecording(null); setNotice('Recording timed out. Keep your full hand in view and try again.'); }
      if (!hands.length) {
        smoothed=null; reset();
        if (motionBuf.current.length && now-(motionBuf.current.at(-1)?.t??0)>400) clearMotion();
        const mr=motionRecRef.current;
        if (mr) {
          const el=now-mr.start, end=MOTION_READY_MS+settings.current.motionSeconds*1000;
          if (updateUI) setMotionRec({label:mr.label,phase:el<MOTION_READY_MS?'ready':'capture',left:Math.max(0,Math.ceil(((el<MOTION_READY_MS?MOTION_READY_MS:end)-el)/1000))});
          if (el>end) finishMotion();
        }
        return;
      }
      for (let h=0;h<hands.length;h++) {
        const lm = hands[h]; if (!lm) continue;
        ctx.strokeStyle = res.handedness[h]?.[0]?.categoryName==='Left'?palette.current.left:palette.current.right; ctx.fillStyle=palette.current.points; ctx.lineWidth=2.5;
        for (const edge of EDGES) { const a=lm[edge[0] ?? 0], b=lm[edge[1] ?? 0]; if (!a || !b) continue; ctx.beginPath(); ctx.moveTo(a.x*c.width,a.y*c.height);ctx.lineTo(b.x*c.width,b.y*c.height);ctx.stroke(); }
        lm.forEach((p,i)=>{ctx.beginPath();ctx.arc(p.x*c.width,p.y*c.height,i===0?5:3,0,Math.PI*2);ctx.fill();});
      }
      const aspect=v.videoWidth/v.videoHeight;
      const raw = cameraShape(combineHands(hands, res.handedness ?? []),aspect);
      const mframe: TimedFrame = { t: now, f: [...raw, ...wristsOf(hands, res.handedness ?? [])] };
      if (!rec && !motionRecRef.current && motionRefs.current.length) motionBuf.current.push(mframe);
      while (motionBuf.current.length && motionBuf.current[0]!.t < now-MOTION_BUFFER_MS) motionBuf.current.shift();
      const mr = motionRecRef.current;
      if (mr) {
        const el = now-mr.start, end = MOTION_READY_MS+settings.current.motionSeconds*1000;
        if (el >= MOTION_READY_MS) mr.frames.push(mframe);
        if (updateUI) setMotionRec({label:mr.label,phase:el<MOTION_READY_MS?'ready':'capture',left:Math.max(0,Math.ceil(((el<MOTION_READY_MS?MOTION_READY_MS:end)-el)/1000))});
        if (el > end) finishMotion();
        return;
      }
      if (!rec && motionRefs.current.length && now>motionState.current.cooldown && now-motionState.current.last>=(motionState.current.hits?40:65)) {
        motionState.current.last = now;
        const hit = matchMotion(motionRefs.current, motionBuf.current);
        const ms = motionState.current;
        if (hit) { ms.hits = ms.cand===hit.label ? ms.hits+1 : 1; ms.cand = hit.label; } else { ms.hits=0; ms.cand=''; }
        if (hit && (ms.hits>=2 || hit.conf>=.85)) {
          ms.cooldown=now+850; ms.hits=0; ms.cand=''; motionBuf.current=[]; reset();
          setCurrent({label:hit.label,conf:hit.conf}); commit(hit.label,true,hit.conf);
          stable.current={label:'',since:now,committed:true}; return;
        }
      }
      if (!rec && now < motionState.current.cooldown) return;
      // Allow natural wrist drift. Only suppress static votes during a clear stroke.
      const recent=motionBuf.current.find(f=>now-f.t<200);
      const stroke=recent && [126,128].some(i=>Math.hypot(mframe.f[i]!-recent.f[i]!,mframe.f[i+1]!-recent.f[i+1]!)>.075);
      if (!rec && (motionState.current.hits || stroke)) {
        smoothed=null; reset(); return;
      }
      const quality = hands.every((lm,i)=> (res.handedness[i]?.[0]?.score ?? 0) >= .75 && lm.every(p=>p.x>.015 && p.x<.985 && p.y>.015 && p.y<.985));
      if (rec && recRef.current) {
        const countdown = Math.max(0, Math.ceil((rec.start+2000-now)/1000));
        if (countdown === 0 && quality && now-rec.last>=65) {
          if (rec.mask === null) rec.mask = handMask(raw);
          if (rec.mask === handMask(raw)) { rec.buf.push(raw.map(v=>Math.round(v*10000)/10000)); rec.last=now; }
        }
        if (updateUI) setRecording({label:rec.label,count:rec.buf.length,countdown});
        if (rec.buf.length>=SAMPLE_COUNT) { saveDataset({...dataRef.current,[rec.label]:[...(dataRef.current[rec.label]??[]),...rec.buf]}); recRef.current=null;setRecording(null);setNotice(`“${rec.label}” recorded. Train your model when ready.`); }
        return;
      }
      if (hands.some(lm=>lm.some(p=>p.x<0||p.x>1||p.y<0||p.y>1))) { reset(); return; }
      // Raw sample gate prevents smoothed transitions from impersonating a trained pose.
      smoothed = smoothed && handMask(smoothed) === handMask(raw) ? raw.map((v,i)=>v*.65+(smoothed?.[i]??v)*.35) : raw;
      const m = modelRef.current; if (!m) return;
      const hit=recognizeStatic(m,references.current,raw,smoothed,settings.current.threshold);
      const result=hit?.label??'';
      history.current.push(result);if(history.current.length>8)history.current.shift();
      if (updateUI) {
        const held=stable.current;
        const hold=result&&held.label===result?Math.min(1,(now-held.since)/settings.current.holdMs):0;
        setCurrent({label:result,conf:hit?.conf??0,hold});
      }
      const previous=stable.current.label;
      const votes=(label:string)=>history.current.filter(x=>x===label).length;
      const voted=result && votes(result)>=4 ? result : previous && votes(previous)>=5 ? previous : '';
      if (voted!==stable.current.label) stable.current={label:voted,since:now,committed:false};
      else if(voted && result===voted && !stable.current.committed && now-stable.current.since>=settings.current.holdMs) {stable.current.committed=true;commit(voted,false,hit!.conf);}
    }; tick();
  }, [commit,palette]);
  function finishMotion() {
    const mr=motionRecRef.current; if(!mr) return; motionRecRef.current=null; setMotionRec(null);
    const take=trainMotionTake(mr.frames);
    if(!take){setNotice('No clear movement was captured. Keep your hands in view and move through the sign.');return;}
    saveMotion({...motionRef.current,[mr.label]:[...(motionRef.current[mr.label]??[]),take]});
    const n=(motionRef.current[mr.label]?.length??0);
    setNotice(`Motion “${mr.label}” take ${n} saved.${n<3?' Record 2–3 takes for better accuracy.':' Motion model updated.'}`);
  }
  const startMotionRecording=(label:string)=>{
    const l=label.trim();if(!l||l==='__none__'||status!=='running'||recRef.current||motionRecRef.current||training)return;
    if(!canEdit())return;clearMotion();reset();setNotice('');motionRecRef.current={label:l,start:performance.now(),frames:[]};setMotionRec({label:l,phase:'ready',left:MOTION_READY_MS/1000});
  };
  const cancelMotionRecording=()=>{motionRecRef.current=null;setMotionRec(null);};
  const deleteMotion=(l:string)=>{if(!canEdit())return;const d={...motionRef.current};delete d[l];saveMotion(d);};
  const stop = () => {
    generation.current++; cancelAnimationFrame(raf.current); stream.current?.getTracks().forEach(t=>t.stop()); stream.current=null;
    landmarker.current?.close();landmarker.current=null;
    if(videoRef.current)videoRef.current.srcObject=null;
    recRef.current=null;setRecording(null);motionRecRef.current=null;setMotionRec(null);clearMotion();setStatus('idle');setHandsSeen(0);setFps(0);reset();
  };
  const start = async () => {
    if(status==='loading'||status==='running')return;
    const token=++generation.current;setStatus('loading');setError('');setNotice('');
    try {
      if(!navigator.mediaDevices?.getUserMedia)throw new Error('Camera access needs a secure browser tab. Open this site in a new tab.');
      const media=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:960},height:{ideal:540},frameRate:{ideal:30,max:30},facingMode:'user'},audio:false});
      if(token!==generation.current){media.getTracks().forEach(t=>t.stop());return;} stream.current=media;
      const vision=await import('@mediapipe/tasks-vision');
      const files=await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.1.0/wasm');
      const options=(delegate:'GPU'|'CPU')=>({baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',delegate},runningMode:'VIDEO' as const,numHands:2,minHandDetectionConfidence:.65,minHandPresenceConfidence:.65,minTrackingConfidence:.65});
      let tracker:HandLandmarker; try {tracker=await vision.HandLandmarker.createFromOptions(files,options('GPU'));}catch{tracker=await vision.HandLandmarker.createFromOptions(files,options('CPU'));}
      if(token!==generation.current){tracker.close();return;}landmarker.current=tracker;
      const v=videoRef.current;if(!v)throw new Error('Camera view is unavailable. Try again.');v.srcObject=media;await v.play();
      if(token!==generation.current)return;setStatus('running');loop();
    }catch(e){if(token!==generation.current)return;stream.current?.getTracks().forEach(t=>t.stop());landmarker.current?.close();landmarker.current=null;setStatus('error');setError(e instanceof Error && e.name==='NotAllowedError'?'Camera permission was denied. Allow camera access in your browser and try again.':e instanceof Error?e.message:'Could not start camera.');}
  };
  const startRecording=(label:string)=>{
    const l=label.trim();if(!l||l==='__none__'||status!=='running'||recRef.current||motionRecRef.current||training)return;
    if(!canEdit())return;clearMotion();reset();setNotice('');recRef.current={label:l,buf:[],start:performance.now(),last:0,mask:null};setRecording({label:l,count:0,countdown:2});
  };
  const cancelRecording=()=>{recRef.current=null;setRecording(null);};
  const doTrain=()=>{
    if(training||recording||motionRecRef.current)return;
    if(!Object.keys(dataRef.current).some(l=>l!=='__none__'&&(dataRef.current[l]?.length??0)>0)){setError('Record at least one sign first.');return;}
    setError('');setNotice('');reset();setTraining({epoch:0,acc:0});
    const w=new Worker(new URL('../../lib/training.worker.ts',import.meta.url),{type:'module'});worker.current=w;
    w.onmessage=event=>{
      const msg=event.data;
      if(msg.type==='progress'){setTraining({epoch:msg.epoch,acc:msg.acc});setAccuracy(msg.acc);}
      if(msg.type==='complete'){modelRef.current=msg.model;setModel(msg.model);setDirty(false);setTraining(null);setNotice('Training complete. Your signs are ready to translate.');try{if(activeSource.current!=='shared')localStorage.setItem(storageKey(MODEL_KEY),JSON.stringify(msg.model));}catch{setError('Model trained, but device storage is full. Export a backup.');}w.terminate();worker.current=null;}
      if(msg.type==='error'){setError(msg.message);setTraining(null);w.terminate();worker.current=null;}
    };
    w.onerror=()=>{setError('Training could not finish. Please try again.');setTraining(null);w.terminate();worker.current=null;};w.postMessage(dataRef.current);
  };
  const cancelTraining=()=>{worker.current?.terminate();worker.current=null;setTraining(null);setNotice('Training cancelled. Your previous model is unchanged.');};
  const deleteSign=(l:string)=>{if(!canEdit())return;const d={...dataRef.current};delete d[l];saveDataset(d);};
  const publishSigns=async()=>{
    if(!window.confirm('Replace the project library with these signs? All visitors will receive the samples and model after you deploy.'))return;
    try{
      const response=await fetch('/__publish-signs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({dataset:dataRef.current,model:modelRef.current,motion:motionRef.current})});
      if(response.status!==204)throw new Error();
      setNotice('Project library saved. Rebuild and deploy to update the public site.');
    }catch{setError('Could not publish. Train your static signs first and use the localhost development server.');}
  };
  const [canPublish,setCanPublish]=useState(false);
  useEffect(()=>{setCanPublish(import.meta.env.DEV && ['localhost','127.0.0.1'].includes(location.hostname))},[]);
  const exportData=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({dataset:dataRef.current,model:modelRef.current,motion:motionRef.current})],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='signsense-data.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  const importData=async(f:File)=>{
    try {
      const raw=JSON.parse(await f.text());
      const library=readLibrary(raw);
      if(!canEdit())return;
      saveDataset(library.dataset);
      if(raw.motion!==undefined)saveMotion(library.motion);
      const m=library.model;
      modelRef.current=m;setModel(m);setDirty(false);setAccuracy(null);
      setNotice(!m && Object.keys(library.dataset).length?'Imported. Train the static signs to activate them.':'Imported signs are ready to use.');
      if(m)try{localStorage.setItem(storageKey(MODEL_KEY),JSON.stringify(m));}catch{setError('Model loaded for this session only. Storage is full.');}
    }catch{setError('This file is not a valid Sign Sense backup.');}
  };
  const motionLabels=Object.keys(motion).filter(l=>(motion[l]?.length??0)>0);
  const labels=Object.keys(dataset).filter(l=>l!=='__none__');
  const modelOutdated=dirty||!!model&&(labels.some(l=>!model.labels.includes(l))||labels.length!==model.labels.filter(l=>l!=='__none__').length);
  return {studio,practice,videoRef,canvasRef,status,error,notice,fps,clipped,handsSeen,dataset,model,current,sentence,setSentence,autoSpeak,setAutoSpeak,threshold,setThreshold,holdMs,setHoldMs,recording,training,accuracy,labels,modelOutdated,motion,motionLabels,motionSeconds,setMotionSeconds,motionRec,startMotionRecording,finishMotion,cancelMotionRecording,deleteMotion,start,stop,speak,voice,startRecording,cancelRecording,doTrain,cancelTraining,deleteSign,source,hasDraft,hasBrowserLibrary,switchLibrary,publishSigns,canPublish,exportData,importData};
}
