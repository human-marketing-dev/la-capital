/* HubSpot forms — one form per landing, mapped in a single place.

   Every landing embeds its form TWICE (hero + closing CTA), so each embed also
   needs a unique `formInstanceId`; HubspotForm derives that from React's useId.

   Field names are identical across all ten forms (verified against the public
   definition endpoint): firstname, lastname, company, phone, email, plus
   tipo_de_sello on the catalog forms and message + archivo_de_cotizacion on the
   fabricación one. HubspotForm maps those to the `generate_lead` parameters. */
export const HUBSPOT_PORTAL_ID = "51558966";
export const HUBSPOT_REGION = "na1";

/** Landing pathname → HubSpot form id. Keep in sync with LANDING_ORIGEN. */
export const LANDING_FORM_ID = {
  "/sellos-hidraulicos-y-neumaticos": "d1a2eff5-7230-4f10-b799-6bbce33c3789",
  "/fabricacion-de-sellos-hidraulicos": "84c1d170-c40c-4b23-9fbf-d2a273a40025",
  "/sellos-hidraulicos-aguascalientes": "41031341-672e-420c-ad3f-66dc62cd67a4",
  "/sellos-hidraulicos-guadalajara": "cc5b4e29-3701-447b-961b-7d75cf2f317c",
  "/sellos-hidraulicos-cdmx": "26672b23-3fdc-478b-9763-77a4b6bd49fa",
  "/sellos-hidraulicos-leon": "4f26e7bf-fca6-4bc3-9f44-b976bddb8c6d",
  "/sellos-hidraulicos-puebla": "3874dbe7-0f61-4148-83c9-b1e78646bd32",
  "/sellos-hidraulicos-queretaro": "723a64d4-28ca-4274-b77b-76d8eee68c26",
  "/sellos-hidraulicos-saltillo": "7050d1c7-454f-443c-9125-33af861eff34",
  "/sellos-hidraulicos-san-luis-potosi": "eb4b1371-8dd7-42d0-9c7a-2c15d7d5de2c",
} as const satisfies Record<string, string>;

export type LandingPath = keyof typeof LANDING_FORM_ID;
