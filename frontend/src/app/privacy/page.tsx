"use client";
import LegalPage from "@/components/landing/LegalPage";
import Link from "next/link";

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="11 Dec 2026">
      <h2>Who we are</h2>
      <p>
        SalesOS (“we”, “us”) provides AI-assisted sales outreach tools across email, WhatsApp, voice, and related channels.
        This policy explains what we collect and how we use it when you visit our site or use the product.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>Account details you provide (name, email, company, workspace settings).</li>
        <li>Lead and conversation data you upload or sync into your workspace.</li>
        <li>Usage and billing information needed to run plans, top-ups, and support.</li>
        <li>Messages you send via the Contact Us form (name, email, phone, company, message).</li>
        <li>Basic technical logs (IP, device/browser) for security and reliability.</li>
      </ul>

      <h2>How we use data</h2>
      <ul>
        <li>To operate the product, process outreach you configure, and show results in your inbox.</li>
        <li>To bill plans and top-ups, prevent abuse, and improve reliability.</li>
        <li>To respond to Contact Us and support requests.</li>
      </ul>

      <h2>Sharing</h2>
      <p>
        We use infrastructure and channel providers (for example hosting, email, WhatsApp, voice, and payments) only as needed
        to deliver the service. We do not sell your personal data.
      </p>

      <h2>Retention</h2>
      <p>
        We keep account and workspace data while your account is active, and Contact Us messages while we need them for support.
        You can ask us to delete account data subject to legal and billing requirements.
      </p>

      <h2>Your choices</h2>
      <p>
        You can update workspace settings in the app, or contact us to request access, correction, or deletion where applicable.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about privacy: use the <Link href="/#contact">Contact Us</Link> form on the homepage, or email your SalesOS admin contact.
      </p>
    </LegalPage>
  );
}
