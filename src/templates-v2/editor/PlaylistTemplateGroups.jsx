import TemplateCardDensity from "./TemplateCardDensity";
import { playlistTemplateGroups } from "./playlist-template-groups.mjs";
export default function PlaylistTemplateGroups({ templates, orientation, isV2, isCompatible, aspectClass, renderCard }) {
  const groups = playlistTemplateGroups({ templates, orientation, isV2, isCompatible, aspectClass });
  return <div className="media-selector grouped tp-playlist-template-groups">
    {groups.length === 0 ? <div className="empty-library compact">Nenhuma template disponível para esta orientação.</div> : groups.map(group => <div key={group.key} className={`preview-library-group tp-playlist-template-group ${group.orientation === "Retrato" ? "is-portrait" : "is-landscape"}`}>
      <TemplateCardDensity title={group.title} gridClassName="preview-library-grid template-library-grid tp-playlist-template-grid" playlistCount={group.items.length}>{group.items.map(renderCard)}</TemplateCardDensity>
    </div>)}
  </div>;
}
