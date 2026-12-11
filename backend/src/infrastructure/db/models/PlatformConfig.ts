import { Schema, Document, Model } from "mongoose";
import { defineModel } from "./define-model";

/** Platform-wide key/value config (payment mode, Razorpay keys, etc.). */
export interface IPlatformConfig extends Document {
  key: string;
  value: string;
  updatedAt: Date;
}

const PlatformConfigSchema = new Schema<IPlatformConfig>(
  {
    key:   { type: String, required: true, unique: true, trim: true },
    value: { type: String, required: true, default: "" },
  },
  { timestamps: { createdAt: false, updatedAt: true } }
);

export const PlatformConfig: Model<IPlatformConfig> = defineModel<IPlatformConfig>(
  "PlatformConfig",
  PlatformConfigSchema,
);

export const PAYMENT_CONFIG_KEYS = {
  mode: "paymentMode",
  keyId: "razorpayKeyId",
  keySecret: "razorpayKeySecret",
  webhookSecret: "razorpayWebhookSecret",
} as const;
