import mongoose, { Schema, Document, Model, Types } from "mongoose";
import { defineModel } from "./define-model";
import type { PlanId } from "@/shared/lib/plans";

/** The company that signed up. Owns its workspaces (one per business line), members and plan. */
export interface IOrganization extends Document {
  name: string;
  ownerUserId: Types.ObjectId;
  plan: PlanId;
  /**
   * End of the prepaid period for `plan` (Razorpay). Past this date the
   * organization is on Free until it pays again. null = no expiry
   * (Free, or a plan set by a superadmin).
   */
  planExpiresAt: Date | null;
  /** JSON overrides of plan limits, set by superadmin */
  customLimits?: string;
  /**
   * May fall back to the platform's own .env credentials (SMTP, Plivo,
   * ElevenLabs, Groq…) for anything it hasn't configured. Only organizations
   * migrated from before multi-tenancy (or switched on by a superadmin) -
   * a new company must never send from, or spend on, the platform's accounts.
   */
  usesPlatformCredentials: boolean;
  /**
   * One key setup for the whole account: every workspace runs on the same
   * provider keys (saving them in one workspace updates all). Unset on accounts
   * from before this existed until the admin picks whose keys to keep.
   */
  sharedSetup?: boolean;
  /**
   * Bought top-up units. Prefer `topUpCredits.credits` (unified wallet).
   * Legacy per-feature keys remain for older purchases.
   */
  topUpCredits?: {
    credits?: number;
    callsMade?: number;
    messagesSent?: number;
    smsSent?: number;
    emailsSent?: number;
    leadsScraped?: number;
    assistantTokens?: number;
  };
  /** Start timestamp of the current subscription credit cycle (resets on plan start/renewal, NOT on 1st of calendar month). */
  cycleStartedAt?: Date;
  /** Base plan credits consumed in the current subscription cycle (stops at monthlyGrant; overflow draws from topUpCredits.credits). */
  cycleCreditsUsed?: number;
  /** Rate-locked per-service credits spent in the current subscription cycle. */
  cycleCreditsByService?: {
    calls?: number;
    whatsapp?: number;
    leads?: number;
    email?: number;
    sms?: number;
    assistant?: number;
  };
  /** Usage snapshot from the calendar month at cycleStartedAt so mid-month renewals start at 0 without erasing Usage analytics. */
  cycleActivityOffset?: {
    month?: string;
    leadsScraped?: number;
    messagesSent?: number;
    callsMade?: number;
    callMinutes?: number;
    emailsSent?: number;
    smsSent?: number;
    assistantTokens?: number;
  };
  createdAt: Date;
  updatedAt: Date;
}

const OrganizationSchema = new Schema<IOrganization>(
  {
    name:        { type: String, required: true, trim: true },
    ownerUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    plan:        { type: String, enum: ["free", "starter", "growth", "pro"], default: "free" },
    planExpiresAt: { type: Date, default: null },
    customLimits: { type: String, default: "" },
    usesPlatformCredentials: { type: Boolean, default: false },
    sharedSetup: { type: Boolean },
    topUpCredits: {
      credits:      { type: Number, default: 0 },
      callsMade:    { type: Number, default: 0 },
      messagesSent: { type: Number, default: 0 },
      smsSent:      { type: Number, default: 0 },
      emailsSent:   { type: Number, default: 0 },
      leadsScraped: { type: Number, default: 0 },
      assistantTokens: { type: Number, default: 0 },
    },
    cycleStartedAt: { type: Date },
    cycleCreditsUsed: { type: Number },
    cycleCreditsByService: {
      calls:     { type: Number, default: 0 },
      whatsapp:  { type: Number, default: 0 },
      leads:     { type: Number, default: 0 },
      email:     { type: Number, default: 0 },
      sms:       { type: Number, default: 0 },
      assistant: { type: Number, default: 0 },
    },
    cycleActivityOffset: {
      month:           { type: String },
      leadsScraped:    { type: Number, default: 0 },
      messagesSent:    { type: Number, default: 0 },
      callsMade:       { type: Number, default: 0 },
      callMinutes:     { type: Number, default: 0 },
      emailsSent:      { type: Number, default: 0 },
      smsSent:         { type: Number, default: 0 },
      assistantTokens: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);

// One owned organization per user - lets the signup/login upsert be race-free.
OrganizationSchema.index({ ownerUserId: 1 }, { unique: true });

export const Organization: Model<IOrganization> = defineModel<IOrganization>("Organization", OrganizationSchema);
