import mongoose, { Schema, Document, Model, Types } from "mongoose";
import { defineModel } from "./define-model";

export interface IUsage extends Document {
  agentId: Types.ObjectId;
  month: string; // "YYYY-MM"
  leadsScraped: number;
  messagesSent: number;
  callsMade: number;
  /** Billable AI-call minutes this month (ceil per call). */
  callMinutes: number;
  emailsSent: number;
  smsSent: number;
  /** AI Assistant chat tokens (prompt + reply) */
  assistantTokens: number;
  /** Credits consumed from the monthly plan grant this month. */
  creditsUsed: number;
}

const UsageSchema = new Schema<IUsage>({
  agentId:      { type: Schema.Types.ObjectId, ref: "Agent", required: true },
  month:        { type: String, required: true }, // e.g. "2026-06"
  leadsScraped: { type: Number, default: 0 },
  messagesSent: { type: Number, default: 0 },
  callsMade:    { type: Number, default: 0 },
  callMinutes:  { type: Number, default: 0 },
  emailsSent:   { type: Number, default: 0 },
  smsSent:      { type: Number, default: 0 },
  assistantTokens: { type: Number, default: 0 },
  creditsUsed:  { type: Number, default: 0 },
});

UsageSchema.index({ agentId: 1, month: 1 }, { unique: true });

export const Usage: Model<IUsage> = defineModel<IUsage>("Usage", UsageSchema);
