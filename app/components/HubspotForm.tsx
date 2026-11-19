"use client";

import Script from "next/script";
import { useCallback, useEffect, useId, useRef } from "react";
import "./hubspot-form.css";
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_EXTENSIONS,
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_LABEL,
  ATTACHMENT_MIME_TYPES,
} from "../lib/leads";
import {
  normalizeEmail,
  normalizePhoneMX,
  pushEvent,
  sha256,
} from "../lib/tracking";

/* HubSpot form (legacy editor) embedded for the national landing. `css: ""`
   disables HubSpot's own stylesheet so the markup inherits the site's look —
   the rules live in the "HubSpot form" section of app/globals.css.

   Since 2026-11-19 every landing uses it (one form per landing, mapped in
   app/lib/hubspot.ts). It does not post to /api/lead, so HubSpot — not Brevo
   nor the Google Sheet — now owns lead delivery for the whole site.

   Measurement parity: it fires the same `generate_lead` dataLayer event as
   LeadForm, with the same keys and the same SHA-256 hashing, so GTM needs no
   change. Email/phone are hashed and never pushed in the clear. */

/** HubSpot internal field names, identical across the ten forms. */
const FIELD_FIRSTNAME = "firstname";
const FIELD_LASTNAME = "lastname";
const FIELD_COMPANY = "company";
const FIELD_SELLO = "tipo_de_sello";
const FIELD_MESSAGE = "message";
const FIELD_EMAIL = "email";
const FIELD_PHONE = "phone";

/* Values come from the payload the embed hands the callbacks, never from the
   DOM: its first argument is `document.querySelector('[data-instance-id=…]')`,
   which is the CONTAINER (not the <form>) and is plain null when the instance
   is gone. The second argument is the reliable one —
     onFormSubmit    → [{ name, value }, …]
     onFormSubmitted → { redirectUrl, submissionValues: { name: value } } */
function valuesFromFields(fields: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!Array.isArray(fields)) return out;
  for (const field of fields) {
    const name = (field as { name?: unknown } | null)?.name;
    if (typeof name !== "string") continue;
    const value = (field as { value?: unknown }).value;
    out[name] = value == null ? "" : String(value);
  }
  return out;
}

function valuesFromSubmission(data: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  const values = (data as { submissionValues?: unknown } | null)?.submissionValues;
  if (!values || typeof values !== "object") return out;
  for (const [name, value] of Object.entries(values)) {
    out[name] = value == null ? "" : String(value);
  }
  return out;
}

/* Fabricación only. HubSpot renders a bare <input type="file"> with no accept
   and no size limit, so we add both after render to match FabricacionForm:
   same accepted formats and the same 3 MB ceiling, with its exact wording. */
function fileProblem(file: File): string {
  const dot = file.name.lastIndexOf(".");
  const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : "";
  if (
    !ATTACHMENT_MIME_TYPES.includes(file.type) ||
    !ATTACHMENT_EXTENSIONS.includes(ext)
  ) {
    return "Formato no válido. Aceptamos PDF, JPG y PNG.";
  }
  if (file.size > ATTACHMENT_MAX_BYTES) {
    return `El archivo supera ${ATTACHMENT_MAX_LABEL}. Sube uno más ligero o envíanoslo por WhatsApp.`;
  }
  return "";
}

const FILE_ERROR_CLASS = "hubspot-file-error";

/** Wires accept + client-side validation onto HubSpot's file input. */
function setUpFileField(container: HTMLElement): void {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input || input.dataset.lcWired === "1") return;
  input.dataset.lcWired = "1";
  input.accept = ATTACHMENT_ACCEPT;

  input.addEventListener("change", () => {
    const previous = input.parentElement?.querySelector(`.${FILE_ERROR_CLASS}`);
    previous?.remove();

    const file = input.files?.[0];
    if (!file) return;
    const problem = fileProblem(file);
    if (!problem) return;

    // Reject it outright, the way FabricacionForm does, so nothing oversized
    // can reach the submit.
    input.value = "";
    const note = document.createElement("p");
    note.className = FILE_ERROR_CLASS;
    note.setAttribute("role", "alert");
    note.textContent = problem;
    input.parentElement?.appendChild(note);
  });
}

type Props = {
  portalId: string;
  formId: string;
  /** Shown in HubSpot's own embed snippet (na1, na2, eu1…). */
  region?: string;
  className?: string;
  /** Picks the generate_lead shape and turns on the file-field wiring. */
  formType?: "lead" | "fabricacion";
};

export function HubspotForm({
  portalId,
  formId,
  region = "na1",
  className,
  formType = "lead",
}: Props) {
  // useId is unique per instance, so two embeds on one page never collide.
  const targetId = `hs-form-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const created = useRef(false);
  const submitted = useRef(false);
  // Values are read on submit (the DOM is still intact) and consumed on the
  // success callback, where HubSpot has already swapped the form for its
  // thank-you message.
  const values = useRef<Record<string, string>>({});

  /* Both callbacks run INSIDE HubSpot's own try block, next to the internal
     dispatch that paints the thank-you message:
       try { yourCallback(...); hubspotInternalTrigger(...); } catch { log }
     So anything that throws here silently cancels the rest of HubSpot's
     post-submit work. Hence: never throw, never return a value, never return a
     Promise. */
  const handleSubmit = useCallback((_form?: unknown, fields?: unknown) => {
    try {
      values.current = { ...values.current, ...valuesFromFields(fields) };
    } catch (err) {
      console.error("[hubspot] no se pudieron leer los campos", err);
    }
  }, []);

  const handleSubmitted = useCallback((_form?: unknown, data?: unknown) => {
    try {
      // HubSpot can fire this more than once; the conversion must reach GTM
      // exactly once.
      if (submitted.current) return;
      submitted.current = true;

      const sent = { ...values.current, ...valuesFromSubmission(data) };

      /* Hashing is async, but this callback must stay synchronous — returning a
         Promise to the embed is not part of its contract. Fire and forget, with
         its own catch so a rejection never surfaces as an unhandled error. */
      void (async () => {
        // Same shape as LeadForm's payload — pushEvent appends the persisted
        // attribution (utm_*, gclid, fbclid) on its own.
        const telefono = sent[FIELD_PHONE] ?? "";
        const correo = sent[FIELD_EMAIL] ?? "";
        /* Same parameters the native forms pushed, with one addition: HubSpot
           splits the old "Nombre completo" into firstname + lastname, so the
           surname travels in its own `apellido` key. The third key keeps each
           form's own meaning — `sello` for the catalog forms, `describe` for
           fabricación, exactly as LeadForm and FabricacionForm did. */
        const gl: Record<string, unknown> = {
          nombre: sent[FIELD_FIRSTNAME] ?? "",
          apellido: sent[FIELD_LASTNAME] ?? "",
          empresa: sent[FIELD_COMPANY] ?? "",
          ...(formType === "fabricacion"
            ? { describe: sent[FIELD_MESSAGE] ?? "" }
            : { sello: sent[FIELD_SELLO] ?? "" }),
          sha256_phone_number: telefono
            ? await sha256(normalizePhoneMX(telefono))
            : "",
        };
        if (correo) {
          gl.sha256_email_address = await sha256(normalizeEmail(correo));
        }
        pushEvent("generate_lead", gl);
      })().catch((err) => {
        console.error("[hubspot] no se pudo registrar generate_lead", err);
      });
    } catch (err) {
      console.error("[hubspot] el callback de envío falló", err);
    }
  }, [formType]);

  /* Readiness is polled instead of taken from <Script onLoad>, for two reasons:
     next/script dedupes by src, so with TWO embeds on one page only the first
     instance gets onLoad and the second would never build its form; and on a
     client-side navigation the script is already cached, so onLoad never fires
     at all. Checking window.hbspt covers every case. */
  useEffect(() => {
    if (created.current) return;
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;

    const build = () => {
      if (cancelled || created.current || !window.hbspt) return false;
      // Set before create() so a Strict Mode double-invoke can't build twice.
      created.current = true;
      window.hbspt.forms.create({
        portalId,
        formId,
        region,
        target: `#${targetId}`,
        /* REQUIRED here: this page embeds the SAME formId twice (hero + closing
           CTA). Without a unique instance id the second embed submits fine but
           never completes its post-submit render, so the thank-you never
           replaces the form. targetId already comes from useId, so it is unique
           per instance and stable across re-renders. */
        formInstanceId: targetId,
        css: "",
        onFormReady: () => {
          if (formType !== "fabricacion") return;
          try {
            const container = document.getElementById(targetId);
            if (container) setUpFileField(container);
          } catch (err) {
            // Same rule as the other callbacks: never throw back into HubSpot.
            console.error("[hubspot] no se pudo preparar el adjunto", err);
          }
        },
        onFormSubmit: handleSubmit,
        onFormSubmitted: handleSubmitted,
      });
      return true;
    };

    if (!build()) {
      timer = setInterval(() => {
        if (build() && timer) clearInterval(timer);
      }, 80);
    }

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [
    portalId,
    formId,
    region,
    targetId,
    formType,
    handleSubmit,
    handleSubmitted,
  ]);

  return (
    <>
      <Script
        src="https://js.hsforms.net/forms/embed/v2.js"
        strategy="afterInteractive"
      />
      <div
        id={targetId}
        className={className ? `hubspot-form ${className}` : "hubspot-form"}
      />
    </>
  );
}
