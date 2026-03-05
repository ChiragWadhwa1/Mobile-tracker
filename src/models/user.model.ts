import { Schema, model, Document, Types } from "mongoose";

export interface ITrackedProduct {
  url:               string;
  label:             string;
  platform:          string;
  addedAt:           Date;
  lastAvailable:     boolean | null;
  lastPrice:         string;
  lastCheckedAt:     Date | null;
  lastNotifiedAt:    Date | null;
  lastNotifiedPrice: string | null;
  checkCount:        number;
  availablePincodes:     string[];  // pincodes where currently in stock
  lastAvailablePincodes: string[];  // pincodes from last notification
}

export interface IUser extends Document {
  _id:        Types.ObjectId;
  telegramId: number;
  username:   string | null;
  firstName:  string | null;
  products:   ITrackedProduct[];
  isActive:   boolean;
  createdAt:  Date;
  updatedAt:  Date;
}

const TrackedProductSchema = new Schema<ITrackedProduct>(
  {
    url:                   { type: String, required: true },
    label:                 { type: String, default: "" },
    platform:              { type: String, required: true },
    addedAt:               { type: Date, default: Date.now },
    lastAvailable:         { type: Boolean, default: null },
    lastPrice:             { type: String, default: "N/A" },
    lastCheckedAt:         { type: Date, default: null },
    lastNotifiedAt:        { type: Date, default: null },
    lastNotifiedPrice:     { type: String, default: null },
    checkCount:            { type: Number, default: 0 },
    availablePincodes:     { type: [String], default: [] },
    lastAvailablePincodes: { type: [String], default: [] },
  },
  { _id: false }
);

const UserSchema = new Schema<IUser>(
  {
    telegramId: { type: Number, required: true, unique: true, index: true },
    username:   { type: String, default: null },
    firstName:  { type: String, default: null },
    products:   { type: [TrackedProductSchema], default: [] },
    isActive:   { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const User = model<IUser>("User", UserSchema);
