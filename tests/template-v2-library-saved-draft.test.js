import test from "node:test";
import assert from "node:assert/strict";
import * as templateV2Schema from "../src/templates-v2/schema.js";

const { NEWS_EDITORIAL_DYNAMIC_TYPE, createTemplateV2Document, createTemplateV2Draft, getTemplateV2LibraryPreviewState } = templateV2Schema;

test("biblioteca assume imediatamente o rascunho confirmado como salvo", () => {
  assert.equal(typeof templateV2Schema.applySavedTemplateV2Draft, "function");
  const published = createTemplateV2Draft(NEWS_EDITORIAL_DYNAMIC_TYPE, { style:{ panelTransparency:10 } });
  const previousDraft = createTemplateV2Draft(NEWS_EDITORIAL_DYNAMIC_TYPE, { style:{ panelTransparency:10 } });
  const savedDraft = createTemplateV2Draft(NEWS_EDITORIAL_DYNAMIC_TYPE, { style:{ panelTransparency:73 } });
  const template = {
    ...createTemplateV2Document({ name:"Editorial anterior", type:NEWS_EDITORIAL_DYNAMIC_TYPE, draft:previousDraft }),
    id:"template-1",
    published,
    status:{ draftRevision:"draft-1", publishedRevision:"published-1", publicationState:"published" },
  };

  const updated = templateV2Schema.applySavedTemplateV2Draft([template], {
    templateId:"template-1",
    name:"Editorial salvo",
    draft:savedDraft,
    draftRevision:"draft-2",
  });
  const thumbnail = getTemplateV2LibraryPreviewState(updated[0]);

  assert.equal(updated[0].identity.name, "Editorial salvo");
  assert.equal(updated[0].status.draftRevision, "draft-2");
  assert.equal(thumbnail.source, "draft");
  assert.equal(thumbnail.config.style.panelTransparency, 73);
  assert.equal(thumbnail.hasUnpublishedChanges, true);
});
