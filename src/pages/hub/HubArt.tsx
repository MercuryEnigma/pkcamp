import type { Zone } from './ZoneButton'

/** Filled versions of the rail's tent, flask and controller. */
const illustrations = {
  camp: (
    <>
      <path d="m27 4 5 8 5-8" fill="none" />
      <path d="M32 12 56 48H8Z" fill="var(--camp-leaf-hover-glow)" />
      <path d="M24 24 32 12l8 12Z" fill="var(--camp-surface)" />
      <path d="M22 48 32 32l10 16Z" fill="var(--camp-on-leaf-accent)" />
    </>
  ),
  lab: (
    <>
      <path
        d="M26 10v9L12 41q-4 7 5 7h30q9 0 5-7L38 19v-9Z"
        fill="var(--camp-surface)"
      />
      <path
        d="M19 30q6-4 13 0t13 0l7 11q4 7-5 7H17q-9 0-5-7Z"
        fill="var(--pc-red)"
      />
      <rect
        x="22"
        y="4"
        width="20"
        height="7"
        rx="3"
        fill="var(--camp-surface)"
      />
      <g fill="var(--camp-on-leaf-warm)" stroke="none">
        <circle cx="25" cy="36" r="2.5" />
        <circle cx="32" cy="41" r="2" />
      </g>
    </>
  ),
  arcade: (
    <>
      <path
        d="M20 9h24q10 0 13 14l3 12c2 10-7 13-13 6l-6-7H23l-6 7c-6 7-15 4-13-6l3-12Q10 9 20 9Z"
        fill="var(--cab-molding)"
      />
      <path d="M14 22h12m-6-6v12" strokeWidth="5" />
      <g fill="var(--camp-highlight)" strokeWidth="2.5">
        <circle cx="38" cy="25" r="3.25" />
        <circle cx="47" cy="19" r="3.25" />
      </g>
    </>
  ),
}

export function HubArt({ zone }: { zone: Zone }) {
  return (
    <svg
      className="hub-tile-art"
      viewBox="0 0 64 52"
      aria-hidden="true"
      stroke="currentColor"
      strokeWidth="3.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {illustrations[zone]}
    </svg>
  )
}
