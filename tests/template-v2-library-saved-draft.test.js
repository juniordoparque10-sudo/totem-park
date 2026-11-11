import test from "node:test";
import assert from "node:assert/strict";
import * as templateV2Schema from "../src/templates-v2/schema.js";

const { WEATHER_PREMIUM_TYPE, createTemplateV2Document, createTemplateV2Draft, getTemplateV2LibraryPreviewState } = templateV2Schema;

test("biblioteca assume imediatamente cada transparência de previsão confirmada como salva", () => {
  assert.equal(typeof templateV2Schema.applySavedTemplateV2Draft, "function");
  for (const forecastCardTransparency of [0, 58, 100]) {
    const published = createTemplateV2Draft(WEATHER_PREMIUM_TYPE, { style:{ forecastCardTransparency:20 } });
    const previousDraft = createTemplateV2Draft(WEATHER_PREMIUM_TYPE, { style:{ forecastCardTransparency:20 } });
    const savedDraft = createTemplateV2Draft(WEATHER_PREMIUM_TYPE, { style:{ forecastCardTransparency } });
    const template = {
      ...createTemplateV2Document({ name:"Previsão anterior", type:WEATHER_PREMIUM_TYPE, draft:previousDraft }),
      id:"template-1",
      published,
      status:{ draftRevision:"draft-1", publishedRevision:"published-1", publicationState:"published" },
    };

    const updated = templateV2Schema.applySavedTemplateV2Draft([template], {
      templateId:"template-1",
      name:"Previsão salva",
      draft:savedDraft,
      draftRevision:`draft-${forecastCardTransparency}`,
    });
    const thumbnail = getTemplateV2LibraryPreviewState(updated[0]);

    assert.equal(updated[0].identity.name, "Previsão salva");
    assert.equal(updated[0].status.draftRevision, `draft-${forecastCardTransparency}`);
    assert.equal(thumbnail.source, "draft");
    assert.equal(thumbnail.config.style.forecastCardTransparency, forecastCardTransparency);
    assert.equal(thumbnail.hasUnpublishedChanges, true);
    assert.equal(updated[0].published.style.forecastCardTransparency, 20);
  }
});
