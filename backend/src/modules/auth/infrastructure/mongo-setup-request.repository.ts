import { SetupRequest } from "@/infrastructure/db/models/SetupRequest";
import type { SetupRequestInput, SetupRequestRepository } from "../domain/auth.ports";

export class MongoSetupRequestRepository implements SetupRequestRepository {
  async create(input: SetupRequestInput) {
    const doc = await SetupRequest.create({ ...input, status: "pending" });
    return { id: String(doc._id) };
  }
}
