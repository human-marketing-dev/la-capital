/* Global ambient types. `window.dataLayer` is the GTM / GA4 event queue; it is
   pushed to today from the WhatsApp widget CTA and will be the target of the
   central tracking helper once GTM is installed. `window.hbspt` is injected by
   the HubSpot forms embed (js.hsforms.net/forms/embed/v2.js), loaded only by
   HubspotForm. */
export {};

/** Subset of the HubSpot v2 embed callbacks we rely on. Each one receives two
    arguments: the form container (a jQuery wrapper only when the page happens
    to load jQuery, a plain element otherwise, and null when the instance is
    gone) plus the payload — an array of { name, value } for onFormSubmit, and
    { redirectUrl, submissionValues } for onFormSubmitted. Typed as `unknown`
    because the shape is not guaranteed and must be narrowed before use. */
type HubspotCallback = (container?: unknown, payload?: unknown) => void;

declare global {
  interface Window {
    dataLayer: Record<string, unknown>[];
    hbspt?: {
      forms: {
        create: (options: {
          portalId: string;
          formId: string;
          region?: string;
          target: string;
          /** Required when the same formId is embedded more than once per page. */
          formInstanceId?: string;
          css?: string;
          onFormReady?: HubspotCallback;
          onFormSubmit?: HubspotCallback;
          onFormSubmitted?: HubspotCallback;
        }) => void;
      };
    };
  }
}
