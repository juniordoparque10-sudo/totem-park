import { useMemo } from "react";
import { getTemplateV2LibraryPreviewState } from "../schema";
import TemplateV2LibraryThumbnail from "./TemplateV2LibraryThumbnail";
export default function TemplateV2PlaylistPickerCard({template,selected,onToggle,typeLabel,orientationLabel,hasCompatibilityWarning=false,loadWeather,loadNews}) {
  const orientation=template.orientation||"Paisagem";
  const pending=useMemo(()=>getTemplateV2LibraryPreviewState(template).hasUnpublishedChanges,[template]);
  return <button type="button" aria-pressed={selected} className={selected?"select-media-card selected":`select-media-card${hasCompatibilityWarning?" awaiting-player-update":""}`} onClick={()=>onToggle(template.id)}>
    <TemplateV2LibraryThumbnail className={`playlist-preview-frame tpv2-picker-thumbnail ${orientation==="Retrato"?"portrait":"landscape"}`} template={template} config={template.published} orientation={orientation} loadWeather={loadWeather} loadNews={loadNews}/>
    <strong>{template.name}</strong><span>{typeLabel} • {template.duration||15}s • {orientationLabel}</span>{pending&&<span className="tpv2-picker-publication-note">Versão publicada · alterações pendentes</span>}{hasCompatibilityWarning&&<em>Compatibilidade pendente</em>}
  </button>;
}
