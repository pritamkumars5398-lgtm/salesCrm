"use client";
import LegalPage from "@/components/landing/LegalPage";
import Link from "next/link";

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="11 Dec 2026">
      <h2>Agreement</h2>
      <p>
        By using SalesOS you agree to these terms. If you use SalesOS for an organization, you confirm you are allowed to accept them on its behalf.
      </p>

      <h2>The service</h2>
      <p>
        SalesOS provides tools to manage leads and run outreach across supported channels. Features, plan limits, and pricing may change;
        material changes to paid plans are reflected in the product or billing screens.
      </p>

      <h2>Your responsibilities</h2>
      <ul>
        <li>Use the product lawfully and respect channel provider rules (email, WhatsApp, voice, SMS).</li>
        <li>Only upload or contact people you have a legitimate right to reach.</li>
        <li>Keep login credentials secure and configure integrations carefully.</li>
        <li>Do not attempt to break, overload, or misuse the platform or other customers’ data.</li>
      </ul>

      <h2>Accounts and billing</h2>
      <p>
        Paid plans and top-ups are charged as shown at checkout. Fees already paid are generally non-refundable except where required by law
        or explicitly stated in a written agreement.
      </p>

      <h2>Data and content</h2>
      <p>
        You retain rights to your lead and conversation content. You grant us permission to process it solely to provide the service.
        See our <Link href="/privacy">Privacy Policy</Link> for details.
      </p>

      <h2>Disclaimer</h2>
      <p>
        The service is provided “as is”. We work to keep it reliable, but we do not guarantee uninterrupted availability or specific sales outcomes.
      </p>

      <h2>Contact</h2>
      <p>
        For questions about these terms, use <Link href="/#contact">Contact Us</Link> on the homepage.
      </p>
    </LegalPage>
  );
}
