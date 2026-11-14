import { useLayoutEffect, useRef } from "react";
import { Cloud, CloudLightning, CloudRain, CloudSun, Moon, Snowflake, Sun } from "lucide-react";
import { TemplateClock, TemplateCTA, TemplateDate, TemplateLogo, TemplateMedia, TemplateNewsTicker, TemplateQRCode, TemplateV2VisualReadyProvider, TemplateWeather } from "./TemplateV2Modules";
import { CLOCK_PRO_TYPE, HERO_BUSINESS_TYPE, KPI_INDICATORS_TYPE, QR_INTERACTION_TYPE, SPORTS_PREMIUM_TYPE, WEATHER_PREMIUM_TYPE, NEWS_EDITORIAL_DYNAMIC_TYPE, MARKET_PREMIUM_TYPE, SMART_LOBBY_TYPE, AGENDA_INFO_TYPE, PROMOTION_CAMPAIGN_TYPE, DIGITAL_MENU_TYPE, getTemplateV2Name } from "./schema";
import SportsPremiumRenderer from "./sports-v2/SportsPremiumRenderer";
import NewsEditorialDynamicRenderer from "./news-editorial-dynamic/NewsEditorialDynamicRenderer";
import MarketPremiumRenderer from "./market-premium/MarketPremiumRenderer";
import SmartLobbyRenderer from "./smart-lobby/SmartLobbyRenderer";
import AgendaInfoRenderer from "./agenda-info/AgendaInfoRenderer";
import PromotionCampaignRenderer from "./promotion-campaign/PromotionCampaignRenderer";
import DigitalMenuRenderer from "./digital-menu/DigitalMenuRenderer";
import KpiIndicatorsRenderer from "./kpi-indicators/KpiIndicatorsRenderer";
import QrInteractionRenderer from "./qr-interaction/QrInteractionRenderer";
import { reportTemplateRenderDiagnostics } from "./render-diagnostics";
import { getConfiguredTemplateWeatherCity } from "./weather-city";
import { selectTemplateV2ForecastDays } from "./dynamic-data";
import "@fontsource-variable/inter/wght.css";
import "./template-v2.css";

function WeatherVectorIcon({ glyph }) {
  const Icon = glyph === "🌙" ? Moon
    : glyph === "⛅" ? CloudSun
    : glyph === "☁" ? Cloud
    : glyph === "🌧" ? CloudRain
    : glyph === "❄" ? Snowflake
    : glyph === "⛈" ? CloudLightning
    : Sun;
  return <Icon aria-hidden="true" focusable="false" />;
}

function HeroBusiness({ config, orientation, name, compact, tv, type, dynamicData, mode }) {
  const style = config.style || {};
  const content = config.content || {};
  const modules = config.modules || {};
  const services = Array.isArray(content.services) ? content.services.slice(0, 4) : [];
  const typography = style.typography || {};
  const logicalWidth = orientation === "Retrato" ? 1080 : 1920;
  const contentRight = config.layout?.contentPosition === "right";
  const visibility = config.visibility || {};
  const visible = (key) => visibility[key] !== false;
  const toContainerWidth = (value, fallback) => `${((Number(value) || fallback) / logicalWidth) * 100}cqw`;

  return (
    <section
      className={`tpv2-root tpv2-hero tpv2-kind-${type} ${orientation === "Retrato" ? "is-portrait" : "is-landscape"} ${contentRight ? "content-right" : "content-left"} ${style.mediaLayout === "full" ? "is-full-background" : "is-split"} ${visible("showContent") ? "" : "is-content-hidden"} ${mode === "thumbnail" ? "is-thumbnail" : ""} ${modules.news?.enabled ? `has-news-ticker ticker-${modules.news.tickerSize || "normal"}` : ""} ${compact ? "is-compact" : ""} ${tv ? "is-tv" : ""}`}
      style={{
        "--tpv2-primary": style.primaryColor || "#1597ff",
        "--tpv2-secondary": style.secondaryColor || "#7755ff",
        "--tpv2-bg": style.backgroundColor || "#07111f",
        "--tpv2-text": style.textColor || "#fff",
        "--tpv2-muted": style.mutedTextColor || "#c5d2e3",
        "--tpv2-overlay": Math.max(0, Math.min(90, Number(style.overlayOpacity ?? 52))) / 100,
        "--tpv2-panel-opacity": `${100 - Math.max(0, Math.min(100, Number(style.panelTransparency ?? 0)))}%`,
        "--tpv2-headline-size": toContainerWidth(typography.headline?.fontSize, 78),
        "--tpv2-headline-line": Math.max(0.82, Math.min(1.5, Number(typography.headline?.lineHeight) || 0.96)),
        "--tpv2-headline-weight": Math.max(400, Math.min(950, Number(typography.headline?.fontWeight) || 900)),
        "--tpv2-subtitle-size": toContainerWidth(typography.subtitle?.fontSize, 26),
        "--tpv2-subtitle-line": Math.max(1, Math.min(1.8, Number(typography.subtitle?.lineHeight) || 1.35)),
        "--tpv2-subtitle-weight": Math.max(400, Math.min(900, Number(typography.subtitle?.fontWeight) || 500)),
        "--tpv2-cta-size": toContainerWidth(typography.cta?.fontSize, 15),
        "--tpv2-cta-line": Math.max(1, Math.min(1.6, Number(typography.cta?.lineHeight) || 1.2)),
        "--tpv2-service-size": toContainerWidth(typography.service?.fontSize, 17),
        "--tpv2-service-line": Math.max(1, Math.min(1.6, Number(typography.service?.lineHeight) || 1.15)),
        "--tpv2-message-gap": toContainerWidth(typography.headline?.blockSpacing, 24),
        "--tpv2-service-gap": toContainerWidth(typography.service?.blockSpacing, 10),
      }}
    >
      {visible("showContent") && <div className="tpv2-copy">
        {(visible("showLogo") || visible("showName")) && <header className="tpv2-brand">
          <TemplateLogo asset={content.logo} name={name} showLogo={visible("showLogo")} showName={visible("showName")} />
        </header>}

        <div className="tpv2-message">
          <span className="tpv2-kicker">Soluções profissionais</span>
          {visible("showHeadline") && <h2>{type === CLOCK_PRO_TYPE && modules.clock?.enabled ? <TemplateClock format={modules.clock.format} large /> : content.headline}</h2>}
          {visible("showSubtitle") && <p>{content.subtitle}</p>}
        </div>

        {visible("showServices") && services.length > 0 && (
          <div className="tpv2-services">
            {services.map((service, index) => (
              <article key={service.id || `${service.title}-${index}`}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <div><strong>{service.title}</strong><small>{service.description}</small></div>
              </article>
            ))}
          </div>
        )}

        {visible("showCta") && <footer className="tpv2-footer">
          <TemplateCTA config={content.cta} />
        </footer>}
      </div>}

      <div className="tpv2-media">
        <TemplateMedia asset={config.media?.primary} fit={style.mediaFit || "cover"} position={style.mediaPosition || "center"} mode={mode} recoverOnWake />
        <div className="tpv2-media-shade" />
        <div className="tpv2-live-modules">
          {modules.weather?.enabled && <TemplateWeather config={modules.weather} data={dynamicData?.weather} />}
          {modules.clock?.enabled && type !== CLOCK_PRO_TYPE && <TemplateClock format={modules.clock.format} />}
        </div>
        {modules.news?.enabled && <TemplateNewsTicker items={dynamicData?.news} config={modules.news} orientation={orientation} />}
      </div>
      {modules.qrCode?.enabled && <TemplateQRCode config={modules.qrCode} logicalWidth={logicalWidth} />}
    </section>
  );
}

function dynamicStyle(config) {
  const style = config.style || {};
  return {"--tpv2-primary":style.primaryColor || "#38bdf8","--tpv2-secondary":style.secondaryColor || "#fbbf24","--tpv2-bg":style.backgroundColor || "#071426","--tpv2-text":style.textColor || "#fff","--tpv2-muted":style.mutedTextColor || "#cbd5e1","--tpv2-overlay":Math.max(0,Math.min(90,Number(style.overlayOpacity ?? 52)))/100,"--tpv2-panel-opacity":`${100-Math.max(0,Math.min(100,Number(style.panelTransparency ?? 0)))}%`};
}

function DynamicBackdrop({ config, mode }) { return <div className="tpv2-dynamic-backdrop"><TemplateMedia asset={config.media?.primary} fit={config.style?.mediaFit || "cover"} position={config.style?.mediaPosition || "center"} mode={mode} recoverOnWake/><div className="tpv2-media-shade"/></div>; }

function ClockPro({ config, orientation, name, dynamicData, mode }) {
  const modules = config.modules || {};
  const weather = dynamicData?.weather;
  const visibility = config.visibility || {};
  return <section className={`tpv2-root tpv2-clock-pro ${orientation === "Retrato" ? "is-portrait" : "is-landscape"} ${mode === "thumbnail" ? "is-thumbnail" : ""} ${modules.news?.enabled ? `has-news-ticker ticker-${modules.news.tickerSize || "normal"}` : ""}`} style={dynamicStyle(config)}><DynamicBackdrop config={config} mode={mode}/>{visibility.showContent !== false && <div className="tpv2-dynamic-panel">{(visibility.showLogo !== false || visibility.showName !== false) && <header><TemplateLogo asset={config.content?.logo} name={name} showLogo={visibility.showLogo !== false} showName={visibility.showName !== false}/></header>}<main><TemplateClock format={modules.clock?.format} large/>{modules.clock?.showDate && <TemplateDate/>}{modules.clock?.showLocal && <span className="tpv2-clock-location">{weather?.city || modules.weather?.city}</span>}{modules.weather?.enabled && <TemplateWeather config={modules.weather} data={weather}/>}</main></div>}{modules.news?.enabled && <TemplateNewsTicker items={dynamicData?.news} config={modules.news} orientation={orientation}/>}</section>;
}

function WeatherPremium({ config, orientation, name, dynamicData, mode }) {
  const weatherConfig = config.modules?.weather || {};
  const weather = dynamicData?.weather;
  const loading = dynamicData?.loading;
  const configuredCity = getConfiguredTemplateWeatherCity(weatherConfig.city);
  const missingCity = mode !== "player" && dynamicData?.weatherError === "missing-city";
  const cityLabel = weather?.city || configuredCity || (mode !== "player" ? "Cidade não configurada" : weatherConfig.city);
  const forecast = selectTemplateV2ForecastDays(weather?.forecast, weatherConfig.forecastDays);
  const visibility = config.visibility || {};
  const forecastCardAlpha = (100 - Math.max(0, Math.min(100, Number(config.style?.forecastCardTransparency ?? 58)))) / 100;
  return <section className={`tpv2-root tpv2-weather-premium ${orientation === "Retrato" ? "is-portrait" : "is-landscape"} ${mode === "thumbnail" ? "is-thumbnail" : ""} ${config.modules?.news?.enabled ? `has-news-ticker ticker-${config.modules.news.tickerSize || "normal"}` : ""}`} style={{...dynamicStyle(config),"--tpv2-forecast-card-alpha":forecastCardAlpha}}><DynamicBackdrop config={config} mode={mode}/>{visibility.showContent !== false && <div className="tpv2-weather-shell"><header>{(visibility.showLogo !== false || visibility.showName !== false) && <TemplateLogo asset={config.content?.logo} name={name} showLogo={visibility.showLogo !== false} showName={visibility.showName !== false}/>} {weatherConfig.showCity && <span>{cityLabel}</span>}</header>{loading ? <div className="tpv2-weather-loading"><i/><i/><i/></div> : missingCity ? <div className="tpv2-weather-unavailable">Selecione uma cidade no editor</div> : weather?.unavailable || !weather ? <div className="tpv2-weather-unavailable">Previsão temporariamente indisponível</div> : <><main>{weatherConfig.showCurrent && <><span className="tpv2-weather-icon"><WeatherVectorIcon glyph={weather.icon}/></span><strong>{weather.temperature}°C</strong><div><b>{weather.condition}</b>{weatherConfig.showFeelsLike && <small>Sensação térmica {weather.sensation}°C</small>}</div></>}</main>{weatherConfig.showForecast && <div className="tpv2-forecast-grid">{forecast.map((day) => <article key={day.date}><span>{day.day}</span><b><WeatherVectorIcon glyph={day.icon}/></b><strong>{day.max}°</strong><small>{day.min}°</small></article>)}</div>}</>}</div>}{config.modules?.news?.enabled && <TemplateNewsTicker items={dynamicData?.news} config={config.modules.news} orientation={orientation}/>}</section>;
}

export default function TemplateV2Renderer({ template, config, orientation, compact = false, tv = false, dynamicData = null, mode = "player", playbackExecutionId = null, effectiveDurationSeconds = null, onVisualEvent = null, previewPlayback = null, visualRecoveryRevision = 0 }) {
  const diagnosticRootRef = useRef(null);
  const resolvedConfig = config || template?.published;
  const type = template?.identity?.templateType || template?.templateType || HERO_BUSINESS_TYPE;
  const resolvedOrientation = orientation || resolvedConfig?.display?.defaultOrientation || "Paisagem";

  useLayoutEffect(() => {
    const report = (phase) => reportTemplateRenderDiagnostics(diagnosticRootRef.current, {
      phase,
      templateId:template?.id || template?.identity?.templateId || "",
      templateName:getTemplateV2Name(template),
      templateType:type,
      playbackExecutionId,
    });
    report("layout");
    const settledTimer = globalThis.setTimeout?.(() => report("stable"), 2000);
    const onAnimationEnd = () => report("transition-end");
    const layer = diagnosticRootRef.current?.closest?.(".player-transition-layer");
    layer?.addEventListener?.("animationend", onAnimationEnd);
    return () => {
      if (settledTimer) globalThis.clearTimeout?.(settledTimer);
      layer?.removeEventListener?.("animationend", onAnimationEnd);
    };
  }, [playbackExecutionId, template, type]);

  if (!resolvedConfig) return null;

  let content;
  if (type === CLOCK_PRO_TYPE) content = <ClockPro config={resolvedConfig} orientation={resolvedOrientation} name={getTemplateV2Name(template)} dynamicData={dynamicData} mode={mode}/>;
  else if (type === WEATHER_PREMIUM_TYPE) content = <WeatherPremium config={resolvedConfig} orientation={resolvedOrientation} name={getTemplateV2Name(template)} dynamicData={dynamicData} mode={mode}/>;
  else if (type === SPORTS_PREMIUM_TYPE) content = <SportsPremiumRenderer config={resolvedConfig} orientation={resolvedOrientation} name={getTemplateV2Name(template)} dynamicData={dynamicData} mode={mode}/>;
  else if (type === NEWS_EDITORIAL_DYNAMIC_TYPE) content = <NewsEditorialDynamicRenderer config={resolvedConfig} orientation={resolvedOrientation} name={getTemplateV2Name(template)} dynamicData={dynamicData} mode={mode} playbackExecutionId={playbackExecutionId} effectiveDurationSeconds={effectiveDurationSeconds} previewPlayback={previewPlayback}/>;
  else if (type === MARKET_PREMIUM_TYPE) content = <MarketPremiumRenderer config={resolvedConfig} orientation={resolvedOrientation} name={getTemplateV2Name(template)} mode={mode} playbackExecutionId={playbackExecutionId} effectiveDurationSeconds={effectiveDurationSeconds}/>;
  else if (type === SMART_LOBBY_TYPE) content = <SmartLobbyRenderer config={resolvedConfig} orientation={resolvedOrientation} name={getTemplateV2Name(template)} mode={mode} playbackExecutionId={playbackExecutionId} effectiveDurationSeconds={effectiveDurationSeconds}/>;
  else if (type === AGENDA_INFO_TYPE) content = <AgendaInfoRenderer config={resolvedConfig} orientation={resolvedOrientation} name={getTemplateV2Name(template)} mode={mode} playbackExecutionId={playbackExecutionId} effectiveDurationSeconds={effectiveDurationSeconds}/>;
  else if (type === PROMOTION_CAMPAIGN_TYPE) content = <PromotionCampaignRenderer config={resolvedConfig} orientation={resolvedOrientation} name={getTemplateV2Name(template)} mode={mode} playbackExecutionId={playbackExecutionId} effectiveDurationSeconds={effectiveDurationSeconds}/>;
  else if (type === DIGITAL_MENU_TYPE) content = <DigitalMenuRenderer config={resolvedConfig} orientation={resolvedOrientation} name={getTemplateV2Name(template)} mode={mode} playbackExecutionId={playbackExecutionId} effectiveDurationSeconds={effectiveDurationSeconds}/>;
  else if (type === KPI_INDICATORS_TYPE) content = <KpiIndicatorsRenderer config={resolvedConfig} orientation={resolvedOrientation} name={getTemplateV2Name(template)} mode={mode} playbackExecutionId={playbackExecutionId} effectiveDurationSeconds={effectiveDurationSeconds}/>;
  else if (type === QR_INTERACTION_TYPE) content = <QrInteractionRenderer config={resolvedConfig} orientation={resolvedOrientation} name={getTemplateV2Name(template)} mode={mode} playbackExecutionId={playbackExecutionId} effectiveDurationSeconds={effectiveDurationSeconds}/>;
  else content = <HeroBusiness config={resolvedConfig} orientation={resolvedOrientation} name={getTemplateV2Name(template)} compact={compact} tv={tv} type={type} dynamicData={dynamicData} mode={mode} isKpi={type === KPI_INDICATORS_TYPE} />;
  return <TemplateV2VisualReadyProvider value={{ playbackExecutionId, onVisualEvent, visualRecoveryRevision }}><div className="tpv2-diagnostic-root" ref={diagnosticRootRef}>{content}</div></TemplateV2VisualReadyProvider>;
}
