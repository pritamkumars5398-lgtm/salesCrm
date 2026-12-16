/** Official-style brand marks for landing “Coming soon” integrations. */
import type { ReactElement, ReactNode } from "react";

type LogoProps = { size?: number };

function Svg({ size = 28, children, viewBox = "0 0 24 24" }: LogoProps & { children: ReactNode; viewBox?: string }) {
  return (
    <svg width={size} height={size} viewBox={viewBox} fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      {children}
    </svg>
  );
}

export function ApolloLogo({ size }: LogoProps) {
  return (
    <Svg size={size} viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="16" fill="#7C3AED" />
      <path
        d="M8.2 22.5L14.4 8.2c.35-.8 1.5-.8 1.85 0L22.5 22.5h-2.35l-1.35-3.2H11.9l-1.35 3.2H8.2zm5.1-5.35h5.05L16 11.6l-2.7 5.55z"
        fill="#fff"
      />
    </Svg>
  );
}

export function MetaLogo({ size }: LogoProps) {
  return (
    <Svg size={size} viewBox="0 0 36 24">
      <path
        d="M24.5 3.2c-1.9 0-3.5.9-4.7 2.4-.4-.6-.9-1.1-1.5-1.5C16.7 3.2 14.9 2.8 13 2.8 8.2 2.8 4 7.4 4 13.5c0 4.6 2.5 7.7 6.1 7.7 1.8 0 3.3-.7 4.5-2.1.4.6.9 1.1 1.5 1.5 1.6.9 3.4 1.3 5.3 1.3 4.8 0 9-4.6 9-10.7 0-4.6-2.5-7.7-6.1-7.7-1.1 0-2.1.2-2.8.7zM12.6 17.8c-1.9 0-3.2-1.8-3.2-4.5 0-3.9 2.2-7.1 4.8-7.1 1.1 0 2 .5 2.7 1.4l-2.8 6.8c-.4 1.9-1.1 3.4-1.5 3.4zm10.5 0c-.4 0-1.1-1.5-1.5-3.4l-2.8-6.8c.7-.9 1.6-1.4 2.7-1.4 2.6 0 4.8 3.2 4.8 7.1 0 2.7-1.3 4.5-3.2 4.5z"
        fill="#0082FB"
      />
    </Svg>
  );
}

export function GoogleAdsLogo({ size }: LogoProps) {
  return (
    <Svg size={size} viewBox="0 0 24 24">
      <path d="M3.5 18.5L10.2 4.2c.4-.85 1.55-.85 1.95 0L15 11.4l-3.4 7.1H3.5z" fill="#FBBC04" />
      <path d="M12.2 4.2c.4-.85 1.55-.85 1.95 0l6.7 14.3H13.5L10.1 11.4 12.2 4.2z" fill="#4285F4" />
      <circle cx="5.2" cy="18.5" r="3.2" fill="#34A853" />
    </Svg>
  );
}

export function LinkedInLogo({ size }: LogoProps) {
  return (
    <Svg size={size} viewBox="0 0 24 24">
      <rect width="24" height="24" rx="4" fill="#0A66C2" />
      <path d="M7.1 9.3H4.4V19h2.7V9.3zM5.75 4.5a1.6 1.6 0 100 3.2 1.6 1.6 0 000-3.2zM19.6 12.6c0-2.7-1.45-4-3.4-4-1.55 0-2.25.85-2.65 1.45V9.3h-2.7c.05.8 0 9.7 0 9.7h2.7v-5.4c0-.3.02-.55.1-.75.25-.55.8-1.1 1.75-1.1 1.25 0 1.75.95 1.75 2.3V19h2.7v-6.4z" fill="#fff" />
    </Svg>
  );
}

export function ZohoLogo({ size }: LogoProps) {
  return (
    <Svg size={size} viewBox="0 0 32 32">
      <rect width="32" height="32" rx="7" fill="#E42527" />
      <path
        d="M8 10.2h16v2.4H13.6L24 21.8v2.4H8v-2.4h10.4L8 12.6v-2.4z"
        fill="#fff"
      />
    </Svg>
  );
}

export function SalesforceLogo({ size }: LogoProps) {
  return (
    <Svg size={size} viewBox="0 0 48 32">
      <path
        d="M20.2 5.2c1.5-1.5 3.6-2.4 5.9-2.4 2.8 0 5.2 1.4 6.6 3.5 1.1-.5 2.3-.8 3.6-.8 4.2 0 7.6 3.4 7.6 7.6 0 .3 0 .5-.05.8 2.5.9 4.3 3.3 4.3 6.1 0 3.6-2.9 6.5-6.5 6.5-.6 0-1.1-.1-1.7-.2-1.2 2.1-3.5 3.5-6.1 3.5-1.4 0-2.8-.4-3.9-1.1-1.3 2.5-3.9 4.2-6.9 4.2-2.5 0-4.7-1.2-6.1-3.1-1 .4-2.1.6-3.2.6-4.2 0-7.6-3.4-7.6-7.6 0-1.5.4-2.8 1.2-4C6.2 15.2 5 12.7 5 9.9c0-4.2 3.4-7.6 7.6-7.6 1.8 0 3.4.6 4.7 1.6 1-.8 2-.5 2.9-.7z"
        fill="#00A1E0"
      />
    </Svg>
  );
}

export function HubSpotLogo({ size }: LogoProps) {
  return (
    <Svg size={size} viewBox="0 0 24 24">
      <path
        d="M18.2 10.2V7.6a2.3 2.3 0 001.3-2.1c0-1.3-1-2.3-2.3-2.3s-2.3 1-2.3 2.3c0 .9.5 1.6 1.3 2.1v2.6a5.3 5.3 0 00-2.9 1.5l-7.5-5.8a2.3 2.3 0 10-.9 1.5l7.3 5.7a5.3 5.3 0 00.1 5.9l-2.3 2.3a2 2 0 10. 1.5l2.3-2.3a5.35 5.35 0 108.8-6.3zM17.2 18.3a2.1 2.1 0 110-4.2 2.1 2.1 0 010 4.2z"
        fill="#FF7A59"
      />
    </Svg>
  );
}

export function PipedriveLogo({ size }: LogoProps) {
  return (
    <Svg size={size} viewBox="0 0 24 24">
      <path
        d="M5 3.5h7.2c3.6 0 5.9 2.1 5.9 5.2 0 2.5-1.5 4.3-3.8 4.9L18.8 20.5h-3.6l-4.1-6.5H8.2v6.5H5V3.5zm3.2 2.7v5.1h3.7c1.9 0 3-1 3-2.6s-1.1-2.5-3-2.5H8.2z"
        fill="#017737"
      />
    </Svg>
  );
}

export function SlackLogo({ size }: LogoProps) {
  return (
    <Svg size={size} viewBox="3.2 3.2 17.6 17.6">
      {/* Classic Slack mark: four colored capsules */}
      <path d="M8.2 12.7a1.55 1.55 0 01-1.55 1.55H5.1A1.55 1.55 0 115.1 11.1h1.55c.86 0 1.55.7 1.55 1.55z" fill="#E01E5A" />
      <path d="M9 12.7A1.55 1.55 0 0110.55 11.1h1.55a1.55 1.55 0 010 3.1h-1.55A1.55 1.55 0 019 12.7z" fill="#E01E5A" />
      <path d="M11.3 8.2A1.55 1.55 0 019.75 6.65V5.1a1.55 1.55 0 013.1 0v1.55c0 .86-.7 1.55-1.55 1.55z" fill="#36C5F0" />
      <path d="M11.3 9A1.55 1.55 0 0112.85 10.55v1.55a1.55 1.55 0 01-3.1 0v-1.55A1.55 1.55 0 0111.3 9z" fill="#36C5F0" />
      <path d="M15.8 11.3A1.55 1.55 0 0117.35 12.85H18.9a1.55 1.55 0 000-3.1h-1.55A1.55 1.55 0 0015.8 11.3z" fill="#2EB67D" />
      <path d="M15 11.3A1.55 1.55 0 0113.45 9.75H11.9a1.55 1.55 0 000 3.1h1.55A1.55 1.55 0 0015 11.3z" fill="#2EB67D" />
      <path d="M12.7 15.8A1.55 1.55 0 0114.25 17.35V18.9a1.55 1.55 0 01-3.1 0v-1.55c0-.86.7-1.55 1.55-1.55z" fill="#ECB22E" />
      <path d="M12.7 15A1.55 1.55 0 0111.15 13.45V11.9a1.55 1.55 0 013.1 0v1.55A1.55 1.55 0 0112.7 15z" fill="#ECB22E" />
    </Svg>
  );
}

export function NotionLogo({ size }: LogoProps) {
  return (
    <Svg size={size} viewBox="0 0 24 24">
      <path
        d="M4.5 3.8l12.2-1.3c.5-.05 1 .3 1.1.8l2.6 15.8c.1.6-.3 1.1-.9 1.2L7.5 21.8c-.55.1-1.05-.3-1.15-.8L3.5 5c-.1-.55.3-1.1.85-1.15.05 0 .1 0 .15-.05z"
        fill="#fff"
        stroke="#111"
        strokeWidth="1.2"
      />
      <path d="M8.2 7.2l.5 11.2 2.1-.2-.3-9.4 2.5 9-.2.05 3.6-.4-.5-11.1-2.3.25.35 8.6L11 7.5l-2.8-.3z" fill="#111" />
    </Svg>
  );
}

export function StripeLogo({ size }: LogoProps) {
  return (
    <Svg size={size} viewBox="0 0 24 24">
      <rect width="24" height="24" rx="5" fill="#635BFF" />
      <path
        d="M11.3 10.1c0-.55.45-.75 1.2-.75 1.05 0 2.4.3 3.45.9V7.4A9.2 9.2 0 0012.5 6.5c-2.85 0-4.75 1.5-4.75 3.95 0 3.85 5.3 3.25 5.3 4.9 0 .65-.55.85-1.35.85-1.15 0-2.65-.45-3.8-1.1v2.9c1.3.55 2.65.8 3.8.8 2.95 0 5-1.45 5-4 0-4.15-5.6-3.4-5.6-4.9z"
        fill="#fff"
      />
    </Svg>
  );
}

export function ShopifyLogo({ size }: LogoProps) {
  return (
    <Svg size={size} viewBox="5.6 3.3 17.6 17.6">
      <path
        d="M16.5 5.2s-.2-.15-.45-.1l-1.55.5S14.1 4.2 13.7 4c-.4-.2-.85-.15-1.35-.05-.5.1-1.05.35-1.45.85-.3.35-.5.75-.55 1.05l-2.05.65c-.35.1-.4.15-.45.45l-1.5 11.35 10.9 1.9 3.35-12.55-3.1-.45z"
        fill="#95BF47"
      />
      <path
        d="M14.5 5.6l-1.55.5s-.4-1.1-.8-1.3c.05 0 .1-.02.15-.02.5-.1 1.05-.15 1.35.05.35.2.7 1.05.85.77z"
        fill="#5E8E3E"
      />
      <path
        d="M12.35 8.55l-.7 3.55s-.55-.25-1-.25c-1.65 0-1.95 1.05-1.95 1.55 0 1.7 2.25 2.35 2.25 2.35l.85-3.55.55-2.65z"
        fill="#fff"
      />
      <path
        d="M12.35 8.55c-.05 0-1.55.45-1.55.45l-.7 3.55s-.55-.25-1-.25c-.35 0-.7.1-.95.3l1.25 4.1s2.25.65 2.25-1.7l.7-6.45z"
        fill="#fff"
        opacity="0.9"
      />
    </Svg>
  );
}

export const INTEGRATION_LOGOS: Record<string, (p: LogoProps) => ReactElement> = {
  Apollo: ApolloLogo,
  "Meta Ads": MetaLogo,
  "Google Ads": GoogleAdsLogo,
  LinkedIn: LinkedInLogo,
  "Zoho CRM": ZohoLogo,
  Salesforce: SalesforceLogo,
  HubSpot: HubSpotLogo,
  Pipedrive: PipedriveLogo,
  Slack: SlackLogo,
  Notion: NotionLogo,
  Stripe: StripeLogo,
  Shopify: ShopifyLogo,
};
