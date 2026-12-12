import mongoose, { Schema, Document, Model, Types } from "mongoose";
import { defineModel } from "./define-model";

export type CronAction =
  | "start_outreach"
  | "sync_apify"
  | "sync_and_contact"
  | "call_leads"
  | "send_report"
  | "pause_agent"
  | "resume_agent";

export interface ICronJob extends Document {
  agentId: Types.ObjectId;
  name: string;
  cronExpression: string;
  action: CronAction;
  /** How many leads to contact/call per run (outreach, sync + contact, call_leads). Not used by sync only. */
  batchSize: number;
  enabled: boolean;
  lastRunAt?: Date;
  nextRunAt?: Date;
  runCount: number;
  /** turned off by Unpublish (not by the user) - Publish turns these back on */
  pausedByUnpublish?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const CronJobSchema = new Schema<ICronJob>(
  {
    agentId:        { type: Schema.Types.ObjectId, ref: "Agent", required: true },
    name:           { type: String, required: true, trim: true },
    cronExpression: { type: String, required: true },
    action:         {
      type: String,
      enum: ["start_outreach", "sync_apify", "sync_and_contact", "call_leads", "send_report", "pause_agent", "resume_agent"],
      required: true,
    },
    batchSize: { type: Number, default: 10, min: 1, max: 100 },
    enabled:   { type: Boolean, default: true },
    lastRunAt: { type: Date },
    nextRunAt: { type: Date },
    runCount:  { type: Number, default: 0 },
    pausedByUnpublish: { type: Boolean, default: false },
  },
  { timestamps: true }
);

CronJobSchema.index({ agentId: 1 });

export const CronJob: Model<ICronJob> = defineModel<ICronJob>("CronJob", CronJobSchema);
