import { Schema, Document, Model, Types } from "mongoose";
import { defineModel } from "./define-model";

/** Per-lead outcome for call / non-campaign schedule runs (shown in History). */
export interface ICronRunItem {
  leadId?: Types.ObjectId | null;
  name: string;
  contact: string;
  state: "queued" | "working" | "contacted" | "failed" | "skipped";
  what: string;
  channel: string | null;
  error: string;
  at?: Date | null;
}

/** One execution of a schedule - what it did, and the outreach campaign it started. */
export interface ICronRun extends Document {
  jobId: Types.ObjectId;
  agentId: Types.ObjectId;
  trigger: "schedule" | "manual";
  status: "running" | "done" | "failed" | "stopped";
  detail: string;
  campaignId?: Types.ObjectId | null;
  /** Lead-level results when there is no campaign (e.g. call_leads). */
  items: ICronRunItem[];
  startedAt: Date;
  finishedAt?: Date;
}

const CronRunItemSchema = new Schema<ICronRunItem>(
  {
    leadId:  { type: Schema.Types.ObjectId, ref: "Lead", default: null },
    name:    { type: String, default: "" },
    contact: { type: String, default: "" },
    state:   { type: String, enum: ["queued", "working", "contacted", "failed", "skipped"], default: "queued" },
    what:    { type: String, default: "" },
    channel: { type: String, default: null },
    error:   { type: String, default: "" },
    at:      { type: Date, default: null },
  },
  { _id: false }
);

const CronRunSchema = new Schema<ICronRun>(
  {
    jobId:      { type: Schema.Types.ObjectId, ref: "CronJob", required: true },
    agentId:    { type: Schema.Types.ObjectId, ref: "Agent", required: true },
    trigger:    { type: String, enum: ["schedule", "manual"], required: true },
    status:     { type: String, enum: ["running", "done", "failed", "stopped"], default: "running" },
    detail:     { type: String, default: "" },
    campaignId: { type: Schema.Types.ObjectId, ref: "Campaign", default: null },
    items:      { type: [CronRunItemSchema], default: [] },
    startedAt:  { type: Date, default: Date.now },
    finishedAt: { type: Date },
  },
  { timestamps: false }
);

CronRunSchema.index({ jobId: 1, startedAt: -1 });
// Keep three months of run history.
CronRunSchema.index({ startedAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

export const CronRun: Model<ICronRun> = defineModel<ICronRun>("CronRun", CronRunSchema);
