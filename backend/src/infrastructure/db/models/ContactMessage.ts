import { Schema, Document, Model } from "mongoose";
import { defineModel } from "./define-model";

/** Landing-page Contact Us submissions for the admin panel. */
export interface IContactMessage extends Document {
  name: string;
  email: string;
  phone: string;
  company: string;
  subject: string;
  message: string;
  status: "new" | "read" | "done";
  source: string;
  createdAt: Date;
  updatedAt: Date;
}

const ContactMessageSchema = new Schema<IContactMessage>(
  {
    name:    { type: String, required: true, trim: true, maxlength: 120 },
    email:   { type: String, required: true, trim: true, lowercase: true, maxlength: 200 },
    phone:   { type: String, default: "", trim: true, maxlength: 40 },
    company: { type: String, default: "", trim: true, maxlength: 160 },
    subject: { type: String, default: "General", trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 4000 },
    status:  { type: String, enum: ["new", "read", "done"], default: "new", index: true },
    source:  { type: String, default: "landing", trim: true },
  },
  { timestamps: true }
);

ContactMessageSchema.index({ createdAt: -1 });

export const ContactMessage: Model<IContactMessage> = defineModel<IContactMessage>(
  "ContactMessage",
  ContactMessageSchema,
);
