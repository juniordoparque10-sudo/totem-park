import { useEffect, useRef, useState } from "react";
import { DENSITY_KEY, densityPolicy, effectiveDensity, readDensity, writeDensity } from "./template-card-density.mjs";
import "./template-card-density.css";
const EVENT = "tpv2-density-change";
function getStorage(){ try { return window.localStorage; } catch { return null; } }
export function LibraryOrientationHeading({ title, orientation, count }) {
  const portrait = orientation === "Retrato";
  return <div className="tpv2-orientation-heading"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">{portrait ? <><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M10 19h4"/></> : <><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M12 17v4m-5 0h10"/></>}</svg><div><h4>{title}</h4><span>{portrait ? "Templates verticais" : "Templates horizontais"} · {count} {count === 1 ? "template" : "templates"}</span></div></div>;
}
export default function TemplateCardDensity({ title, gridClassName="", children, orientation, count, playlistCount }) {
  const ref=useRef(null);
  const [width,setWidth]=useState(0);
  const [prefs,setPrefs]=useState(()=>readDensity(getStorage()));
  useEffect(()=>{
    const element=ref.current;
    if(!element)return;
    const measure=()=>setWidth(element.clientWidth);
    measure();
    const observer=typeof ResizeObserver==="function" ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    window.addEventListener("resize",measure);
    const sync=e=>{if(e.type===EVENT)setPrefs(e.detail);else if(e.key===DENSITY_KEY)setPrefs(readDensity(getStorage()));};
    window.addEventListener(EVENT,sync);window.addEventListener("storage",sync);
    return ()=>{observer?.disconnect();window.removeEventListener("resize",measure);window.removeEventListener(EVENT,sync);window.removeEventListener("storage",sync);};
  },[]);
  const policy=densityPolicy(width), columns=effectiveDensity(width,prefs);
  function choose(value){const storage=getStorage();const next={...prefs,...writeDensity(storage,policy.tier,value)};setPrefs(next);window.dispatchEvent(new CustomEvent(EVENT,{detail:next}));}
  return <div className="tpv2-density-shell" ref={ref}>
    <div className="tpv2-density-head">{orientation ? <LibraryOrientationHeading title={title} orientation={orientation} count={count}/> : <h4>{title}{Number.isInteger(playlistCount) && <span className="tp-playlist-group-count"> · {playlistCount}</span>}</h4>}<div role="group" aria-label="Tamanho dos cards" className="tpv2-density-options">
      {policy.options.map(count=><button type="button" key={count} title={`${count} por linha`} aria-label={`${count} por linha`} aria-pressed={columns===count} onClick={()=>choose(count)}><svg viewBox="0 0 24 18" width="24" height="18" aria-hidden="true">{Array.from({length:count*2},(_,i)=><rect key={i} x={1+i%count*22/count} y={1+Math.floor(i/count)*9} width={22/count-1.5} height="7" rx="1" fill="currentColor"/>)}</svg></button>)}
    </div></div>
    <div className={`${gridClassName} tpv2-density-grid`} style={{"--tpv2-density-columns":columns}}>{children}</div>
  </div>;
}
