import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { loadCatalog, parseContract, type Catalog, type Machine, type Part } from './catalog';
import type { ModelViewer, SceneState } from './viewer';
import { Icon } from './Icons';
import { EXPLODED_SLIDER_MAX, UNITS_PER_PHASE, explodedSteps, currentExplodedPhase, supportsGuidedExploded } from './explodedSteps';
import './style.css';

const initial:SceneState = {selected:null,ghost:false,running:false,explode:0,assemblyStep:null,explodedAmount:null};
const emptyParts:Part[] = [];

function Viewer({machine,parts,state,onSelect,onReady,viewerRef}:{
 machine:Machine; parts:Part[]; state:SceneState; onSelect:(id:string)=>void; onReady:(ready:boolean)=>void; viewerRef:React.RefObject<ModelViewer|null>
}) {
 const surface = useRef<HTMLDivElement>(null);
 const stateRef = useRef(state);
 const [phase,setPhase] = useState<'loading'|'ready'|'failed'>('loading');
 const [revision,setRevision] = useState(0);
 useEffect(()=>{stateRef.current=state;viewerRef.current?.setState(state)},[state,viewerRef]);

 useEffect(()=>{
  let disposed=false, scene:ModelViewer|undefined;
  setPhase('loading');
  onReady(false);
  const abort = new AbortController();
  const load = async () => {
   try {
    const {ModelViewer:Engine} = await import('./viewer');
    if(!surface.current || disposed) return;
    const contractResponse = machine.contractUrl ? await fetch(machine.contractUrl,{signal:abort.signal}) : undefined;
    if(contractResponse && !contractResponse.ok) throw new Error('Missing model metadata.');
    const meta = contractResponse ? parseContract(await contractResponse.json()) : {cameraPosition:[.79,.45,1.05] as [number,number,number],cameraTarget:[0,.02,-.09] as [number,number,number],rotationAxis:[0,0,1] as [number,number,number],flowPath:[]};
    if (disposed || !surface.current) return;
    scene=new Engine(surface.current,{onSelect});
    viewerRef.current=scene;
    await scene.load(machine.modelUrl,parts,meta);
    if(disposed)return;
    scene.setState(stateRef.current);
    setPhase('ready');
    onReady(true);
   } catch(error) {
    if(disposed)return;
    scene?.destroy();
    if(viewerRef.current===scene)viewerRef.current=null;
    console.warn('Model viewport unavailable:',error instanceof Error ? error.message : 'Unknown error');
    setPhase('failed');
    onReady(false);
   }
  };
  void load();
  return ()=>{
   disposed=true; abort.abort();
   if(viewerRef.current===scene)viewerRef.current=null;
   scene?.destroy();
  };
 },[machine,parts,onReady,onSelect,viewerRef,revision]);
 return <div className="viewer" ref={surface} data-viewer={phase} data-exploded-amount={state.explodedAmount ?? 'off'} data-xray={String(state.ghost && state.explodedAmount == null)} data-flow={String(phase==='ready' && state.running && state.explode <= .001 && state.assemblyStep === null && state.explodedAmount == null)} aria-label="Interactive 3D model">
  {phase==='loading'&&<div className="stage-message" role="status">Loading 3D model…</div>}
  {phase==='failed'&&<div className="stage-message" role="status"><b>3D view unavailable</b><span>You can still explore the component list.</span><button className="outline" onClick={()=>setRevision(n=>n+1)}>Try again</button></div>}
  {phase==='ready'&&!state.ghost&&state.explodedAmount==null&&<p className="viewer-hint"><Icon name="inside"/><span><b>View</b> / Show inside</span></p>}
 </div>;
}

function App(){
 const [catalog,setCatalog] = useState<Catalog|null>(null);
 const [catalogSource,setCatalogSource] = useState<'sheet'|'bundled'|'loading'>('loading');
 const [catalogError,setCatalogError] = useState(false);
 const [catalogRevision,setCatalogRevision] = useState(0);
 const [machineId,setMachineId] = useState('');
 const [state,setState] = useState<SceneState>(initial);
 const [partsOpen,setPartsOpen]=useState(false);
 const [viewOpen,setViewOpen]=useState(false);
 const [ready,setReady]=useState(false);
 const viewerRef=useRef<ModelViewer|null>(null);
 const partsButton=useRef<HTMLButtonElement>(null);
 const partsPanel=useRef<HTMLDivElement>(null);
 const viewButton=useRef<HTMLButtonElement>(null);
 const viewPanel=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  let current=true;
  const apply = ({source,...result}: Awaited<ReturnType<typeof loadCatalog>>) => {
   if (!current) return;
   setCatalog(previous=>previous && JSON.stringify(previous)===JSON.stringify(result) ? previous : result);
   setCatalogSource(source);
   setMachineId(previous=>result.machines.some(m=>m.status==='active' && m.id===previous)
    ? previous : result.machines.find(m=>m.status==='active')!.id);
  };
  loadCatalog(import.meta.env.VITE_SHEET_MACHINES_CSV_URL,import.meta.env.VITE_SHEET_PARTS_CSV_URL,apply)
   .then(apply)
   .catch(()=>{if(current)setCatalogError(true)});
  return ()=>{current=false};
 },[catalogRevision]);
 const machines=useMemo(()=>catalog?.machines.filter(m=>m.status==='active') ?? [],[catalog]);
 const machine=machines.find(m=>m.id===machineId);
 const parts=useMemo(()=>catalog?.parts.filter(p=>p.machineId===machineId)??emptyParts,[catalog,machineId]);
 const sliderValue=state.explodedAmount??null;
 const guiding=sliderValue!==null;
 const phase=guiding ? currentExplodedPhase(sliderValue) : null;
 const step=phase ? explodedSteps[phase.groupIndex] : null;
 const movingName=phase?.kind==='part' ? parts.find(p=>p.id===phase.id)?.name : step?.title;
 const scrubHint=sliderValue===0 ? 'Pull a group away, then spread its parts.' : sliderValue===EXPLODED_SLIDER_MAX ? 'All 12 parts visible. The volute casing stays in the centre.' : phase?.kind==='part' ? `Separate: ${movingName}` : `Pull out: ${movingName}`;
 const sliderRef=useRef<HTMLInputElement>(null);
 const pendingScrub=useRef<number|null>(null);
 const scrubFrame=useRef<number|null>(null);
 const queueScrub=(amount:number)=>{
  pendingScrub.current=amount;
  if(scrubFrame.current!==null)return;
  scrubFrame.current=requestAnimationFrame(()=>{
   scrubFrame.current=null;
   const value=pendingScrub.current;pendingScrub.current=null;
   if(value!==null)setState(old=>old.explodedAmount==null||old.explodedAmount===value?old:{...old,explodedAmount:value});
  });
 };
 useEffect(()=>()=>{if(scrubFrame.current!==null)cancelAnimationFrame(scrubFrame.current);},[]);
 useEffect(()=>{if(guiding)sliderRef.current?.focus({preventScroll:true});},[guiding]);
 const supportsGuided=!!machine && supportsGuidedExploded(machine.modelUrl,parts.map(p=>p.id));
 const part=parts.find(p=>p.id===state.selected);
 const groups=useMemo(()=>[...new Set(parts.map(p=>p.group))],[parts]);
 const order=useMemo(()=>parts.filter(p=>p.detachable).sort((a,b)=>(a.assemblyOrder??0)-(b.assemblyOrder??0)),[parts]);
 const assemblyStepIdx=state.assemblyStep===null ? -1 : state.assemblyStep===0 ? 0 : order.findIndex(p=>p.assemblyOrder===state.assemblyStep)+1;

 const pick=useCallback((id:string)=>{
  setState(old=>({...old,selected:id}));
 },[]);
 const fromList=(id:string)=>{
  pick(id);
  setPartsOpen(false);
  requestAnimationFrame(()=>partsButton.current?.focus());
 };
 const toggleRun=()=>{
  if(!ready)return;
  setState(old=>old.explodedAmount != null || old.explode > .001 || old.assemblyStep !== null ? old : {...old,running:!old.running});
 };
 const openExploded=() => {
  setState(old=>({...old,selected:null,running:false,explode:0,assemblyStep:null,explodedAmount:0}));
  setViewOpen(false);setPartsOpen(false);
 };
 const leaveExploded=()=>{
  setState(old=>({...old,selected:null,explodedAmount:null}));
  requestAnimationFrame(()=>viewButton.current?.focus());
 };
 const reset=()=>{
  setState(initial);
  viewerRef.current?.resetCamera();
  setViewOpen(false);
  requestAnimationFrame(()=>viewButton.current?.focus());
 };
 const changeMachine=(id:string)=>{
  setMachineId(id);setState(initial);setReady(false);setPartsOpen(false);setViewOpen(false);
 };
 const assembly=(index:number)=>{
  const idx=Math.max(0,Math.min(order.length,index));
  const item=order[idx-1];
  if(idx===order.length)
   setState(old=>({...old,explode:0,assemblyStep:null,selected:item?.id??null}));
  else
   setState(old=>({...old,running:false,explode:0,assemblyStep:item?.assemblyOrder??0,selected:item?.id??null}));
 };
 useEffect(()=>{
  if(partsOpen) partsPanel.current?.querySelector<HTMLButtonElement>('button')?.focus();
  if(viewOpen) viewPanel.current?.querySelector<HTMLElement>('button, input')?.focus();
  const escape=(event:KeyboardEvent)=>{
   if(event.key!=='Escape')return;
   if(partsOpen){setPartsOpen(false);partsButton.current?.focus()}
   if(viewOpen){setViewOpen(false);viewButton.current?.focus()}
  };
  const outside=(event:PointerEvent)=>{
   const el=event.target;
   if(!(el instanceof Node))return;
   if(partsOpen && !partsPanel.current?.contains(el) && !partsButton.current?.contains(el))setPartsOpen(false);
   if(viewOpen && !viewPanel.current?.contains(el) && !viewButton.current?.contains(el))setViewOpen(false);
  };
  document.addEventListener('keydown',escape);document.addEventListener('pointerdown',outside);
  return ()=>{document.removeEventListener('keydown',escape);document.removeEventListener('pointerdown',outside)};
 },[partsOpen,viewOpen]);

 return <div className="app" data-catalog-source={catalogSource} data-guided={guiding}>
  <a className="skip" href="#part-info">Skip to component details</a>
  <header className="brand"><div className="wordmark"><span className="atlas-mark"><Icon name="pump"/></span><h1>MechAtlas <span>3D</span></h1></div><span className="edition">ENGINEERING LAB</span></header>
  {!machine ? <main className="catalog-status" aria-live="polite">{catalogError?<><strong>Model catalog unavailable</strong><button className="outline" onClick={()=>{setCatalogError(false);setCatalogRevision(n=>n+1)}}>Try again</button></>: 'Loading model catalog…'}</main> : <>
  <main className="lab">
   <section className="model" aria-label="Model workspace">
    <div className="model-switch">
     <label htmlFor="machine-select">3D Model</label>
     <div className="select-wrap"><Icon name="model" className="model-icon"/><select id="machine-select" value={machineId} onChange={e=>changeMachine(e.target.value)}>
      {machines.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
     </select><Icon name="down" className="select-chevron"/></div>
    </div>
    <Viewer key={machineId} machine={machine} parts={parts} state={state} onSelect={pick} onReady={setReady} viewerRef={viewerRef}/>
   </section>
   <aside className="inspector" id="part-info" aria-label="Component details">
    <div className="index-label"><span><Icon name="parts"/> COMPONENTS</span><span>{String(parts.length).padStart(2,'0')}</span></div>
    {step&&<section className="exploded-guide" aria-label="Exploded view steps">
     <div className="guide-kicker"><Icon name="explode"/><span>EXPLODED VIEW</span><span className="step-count">{phase!.groupIndex+1} / {explodedSteps.length}</span></div>
     <div className="guide-controls guide-slider">
      <label htmlFor="explode-progress">Explode parts</label>
      <input ref={sliderRef} id="explode-progress" type="range" min={0} max={EXPLODED_SLIDER_MAX} step={1} defaultValue={0}
       aria-valuetext={sliderValue===0 || sliderValue===EXPLODED_SLIDER_MAX ? scrubHint : `${scrubHint}, ${((sliderValue!-1)%UNITS_PER_PHASE)+1}%`}
       onChange={e=>queueScrub(e.currentTarget.valueAsNumber)}/>
      <div className="slider-labels"><span>Assembled</span><span>All parts</span></div>
      <button className="bare guide-exit" onClick={leaveExploded}>Reassemble</button>
     </div>
     <h2 aria-live="polite">{step.title}</h2>
     <p>{step.description}</p><p className="scrub-hint">{scrubHint}</p>
     <div className="guide-parts">{step.ids.map(id=><button key={id} className="bare" aria-pressed={state.selected===id} onClick={()=>pick(id)}>{parts.find(p=>p.id===id)?.name??id}</button>)}</div>
    </section>}
    {(!step || part) && <div className="part-text" aria-live="polite" aria-atomic="true">
     {part&&<div className="part-group">{part.group}</div>}<h2>{part?.name??'Explore the pump'}</h2>
     <p>{part?.description??'Select a part to learn its English name and what it does.'}</p>
    </div>}
    <div className="part-actions">
     <button ref={partsButton} className="outline" aria-expanded={partsOpen} aria-controls="parts-panel" onClick={()=>{setPartsOpen(!partsOpen);setViewOpen(false)}}><Icon name="parts"/> Parts</button>
     {partsOpen&&<div ref={partsPanel} id="parts-panel" className="parts-panel">
      <div className="panel-heading"><strong><Icon name="parts"/> Parts</strong><button className="bare dismiss" aria-label="Close parts" onClick={()=>{setPartsOpen(false);partsButton.current?.focus()}}><Icon name="close"/></button></div>
      <div className="parts-content">
       {groups.map(group=><section key={group}><h3>{group}</h3><ul>{parts.filter(p=>p.group===group).map(p=><li key={p.id}><button aria-pressed={p.id===state.selected} onClick={()=>fromList(p.id)}>{p.name}</button></li>)}</ul></section>)}
      </div>
     </div>}
    </div>
   </aside>
  </main>
  <footer className="toolbar" aria-label="Model controls">
   <button className="primary" onClick={toggleRun} disabled={!ready || state.explode > .001 || state.assemblyStep !== null || guiding}><Icon name={state.running?'pause':'run'}/>{state.running?'Pause':'Run'}</button>
   <div className="view-wrap">
    <button className="outline" ref={viewButton} disabled={!ready} aria-expanded={viewOpen} aria-controls="view-panel" onClick={()=>{setViewOpen(!viewOpen);setPartsOpen(false)}}><Icon name="view"/> View <Icon name="down" className="view-chevron"/></button>
    {viewOpen&&<div ref={viewPanel} className="view-panel" id="view-panel">
     {!guiding&&<button className="bare inside-toggle" aria-pressed={state.ghost} onClick={()=>setState(old=>({...old,ghost:!old.ghost}))}>
      <span className="action-label"><Icon name="inside"/> Show inside</span><span className="inside-toggle-track" aria-hidden="true"><span/></span>
     </button>}
     {guiding ? <button className="bare view-action" onClick={()=>{leaveExploded();setViewOpen(false)}}><Icon name="assembly"/> Assembled view</button> : state.assemblyStep!==null ? <div className="assembly">
      <p role="status"><strong><Icon name="assembly"/> Assembly</strong> · {assemblyStepIdx} of {order.length}</p>
      <p>{order[assemblyStepIdx] ? `Next: ${order[assemblyStepIdx].name}` : ''}</p>
      <div className="assembly-buttons"><button className="outline" disabled={assemblyStepIdx===0} onClick={()=>assembly(assemblyStepIdx-1)}>Back</button><button className="primary" onClick={()=>assembly(assemblyStepIdx+1)}>{assemblyStepIdx===order.length-1?'Finish':'Next'}</button></div>
      <button className="bare" onClick={()=>setState(old=>({...old,assemblyStep:null}))}>Exit assembly</button>
     </div> : <>
      {supportsGuided ? <button className="bare view-action" onClick={openExploded}><Icon name="explode"/> Exploded view</button> : <label className="explode" htmlFor="explode"><span className="action-label"><Icon name="explode"/> Explode</span><input id="explode" type="range" min="0" max="100" value={Math.round(state.explode*100)} onChange={e=>setState(old=>({...old,running:false,explode:Number(e.target.value)/100}))}/></label>}
      <button className="bare view-action" disabled={!order.length} onClick={()=>assembly(0)}><Icon name="assembly"/> Assembly</button>
     </>}
     <button className="bare view-action" onClick={guiding?()=>{viewerRef.current?.resetExplodedAngle();setViewOpen(false);viewButton.current?.focus()}:reset}><Icon name="reset"/> {guiding?'Reset angle':'Reset View'}</button>
    </div>}
   </div>
   <span className="gesture-hint"><span><Icon name="rotate"/> Drag to rotate</span><span><Icon name="zoom"/> Zoom to inspect</span></span>
  </footer>
  </>}
 </div>;
}

createRoot(document.getElementById('root')!).render(<App />);
