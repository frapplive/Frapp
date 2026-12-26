const CLOTH = { plain: "#d98f3e", dark: "#b06f28", light: "#eba956" };

/** A couch for two, 392 across, around its middle. */
export function Couch() {
  return (
    <>
      <path d="M-168 74l-6 22h16l6-22ZM168 74l6 22h-16l-6-22Z" fill="#5a3a22" />
      <path d="M-178-58q0-30 30-30H148q30 0 30 30V74H-178Z" fill={CLOTH.dark} />
      <path
        d="M-150-66q0-10 10-10H-4V14H-150ZM4-76H140q10 0 10 10V14H4Z"
        fill={CLOTH.plain}
      />
      <path d="M-152 10H-2V44H-152ZM2 10H152V44H2Z" fill={CLOTH.light} />
      <path
        d="M-152 44H152V74H-152ZM-196-16q0-20 24-20t24 20V78H-196ZM148-16q0-20 24-20t24 20V78H148Z"
        fill={CLOTH.plain}
      />
      <path
        d="M-196-16q0-20 24-20t24 20-24 20-24-20ZM196-16q0-20-24-20t-24 20 24 20 24-20Z"
        fill={CLOTH.light}
      />
    </>
  );
}
