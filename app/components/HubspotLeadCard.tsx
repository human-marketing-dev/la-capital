import type { CSSProperties } from "react";
import { HubspotForm } from "./HubspotForm";

/* Drop-in replacement for <LeadForm> that renders the HubSpot embed instead of
   the native form, inside the SAME card (badge + headline + white panel). Used
   only where it is passed explicitly through the `form` slot of <Hero> /
   <ClosingCta>; LeadForm stays untouched and keeps serving every other landing.

   The card chrome is duplicated from LeadForm on purpose: extracting it would
   mean editing a component that eight other landings render, for no gain here.
   If the card ever gets restyled, both files need the change — hence this note.

   Server component: the chrome is static. The legal note hides itself in CSS
   (.hubspot-form:has(.submitted-message)), so no state and no re-render can get
   anywhere near HubSpot's DOM after a submit. */
const badgeStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  background: "var(--brand-tint)",
  color: "var(--brand-press)",
  fontFamily: "var(--font-display)",
  textTransform: "uppercase",
  letterSpacing: "0.1em",
  fontSize: "0.68rem",
  fontWeight: 600,
  padding: "6px 12px",
  borderRadius: 999,
  marginBottom: 16,
};

/* Same copy and same styles as LeadForm's note; plain text, no link there
   either. NOTE: LeadForm only renders it on the hero variant — here it shows on
   both, as requested, so the closing card gains a line the native one lacks. */
const legalStyle: CSSProperties = {
  fontSize: "0.76rem",
  color: "var(--gray-400)",
  textAlign: "center",
  margin: 0,
};

export function HubspotLeadCard({
  portalId,
  formId,
  region,
  variant = "hero",
  formType = "lead",
  badge = "Cotiza tu sello",
  headline = "¿Qué sello necesitas? Te cotizamos con asesoría técnica.",
}: {
  portalId: string;
  formId: string;
  region?: string;
  variant?: "hero" | "cta";
  /** "fabricacion" switches the analytics payload and wires the file field. */
  formType?: "lead" | "fabricacion";
  /** Hero-only chrome. Defaults match LeadForm; the fabricación landing
      overrides both to match FabricacionForm. */
  badge?: string;
  headline?: string;
}) {
  const isHero = variant === "hero";

  const cardStyle: CSSProperties = {
    background: "#fff",
    borderRadius: 14,
    boxShadow: isHero
      ? "0 24px 60px rgba(0,0,0,.4)"
      : "0 20px 50px rgba(14,15,16,.2)",
    padding: "clamp(24px,2.5vw,34px)",
    color: "var(--text-body)",
  };

  return (
    <div style={cardStyle}>
      {isHero ? <span style={badgeStyle}>{badge}</span> : null}

      {isHero ? (
        <h2
          style={{
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            fontSize: "1.55rem",
            lineHeight: 1.08,
            textTransform: "uppercase",
            color: "var(--ink-900)",
          }}
        >
          {headline}
        </h2>
      ) : null}

      {/* gap 14 matches the spacing inside LeadForm's <form>, so the note sits
          the same distance below the button. */}
      <div
        style={{
          marginTop: isHero ? 20 : 0,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <HubspotForm
          portalId={portalId}
          formId={formId}
          region={region}
          formType={formType}
        />
        <p className="hubspot-legal" style={legalStyle}>
          Al enviar aceptas nuestro aviso de privacidad.
        </p>
      </div>
    </div>
  );
}
