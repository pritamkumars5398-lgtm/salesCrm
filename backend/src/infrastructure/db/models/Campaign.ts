import mongoose, { Schema, Document, Model, Types } from "mongoose";
import { defineModel } from "./define-model";

export type CampaignStatus = "pending" | "running" | "completed" | "failed" | "stopped";

export interface ICampaignError {
  leadId: Types.ObjectId;
  leadName: string;
  reason: string;
}

export interface ICampaign extends Document {
  agentId: Types.ObjectId;
  trigger: "publish" | "cron" | "manual" | "retry";
  status: CampaignStatus;
  total: number;
  sent: number;
  failed: number;
  skipped: number;
  failures: ICampaignError[];
  leadIds: Types.ObjectId[];
  startedAt?: Date;
  finishedAt?: Date;
  /** heartbeat used to detect and resume stalled runs */
  lastProgressAt?: Date;
  /** why a scheduled campaign is paused right now (outside calling hours, lines busy) */
  waitingReason?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const CampaignSchema = new Schema<ICampaign>(
  {
    agentId: { type: Schema.Types.ObjectId, ref: "Agent", required: true },
    trigger: { type: String, enum: ["publish", "cron", "manual", "retry"], default: "manual" },
    status:  { type: String, enum: ["pending", "running", "completed", "failed", "stopped"], default: "pending" },
    total:   { type: Number, default: 0 },
    sent:    { type: Number, default: 0 },
    failed:  { type: Number, default: 0 },
    skipped: { type: Number, default: 0 },
    failures: [{
      leadId:   { type: Schema.Types.ObjectId, ref: "Lead" },
      leadName: { type: String },
      reason:   { type: String },
    }],
    leadIds: [{ type: Schema.Types.ObjectId, ref: "Lead" }],
    startedAt:      { type: Date },
    finishedAt:     { type: Date },
    lastProgressAt: { type: Date },
    waitingReason:  { type: String, default: null },
  },
  { timestamps: true }
);

CampaignSchema.index({ agentId: 1, status: 1, createdAt: -1 });

export const Campaign: Model<ICampaign> = defineModel<ICampaign>("Campaign", CampaignSchema);
